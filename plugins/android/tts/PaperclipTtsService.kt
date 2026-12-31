package com.arkp.paperclip

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.core.app.NotificationCompat
import androidx.media.app.NotificationCompat as MediaNotificationCompat
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Native foreground Service hosting an Android [TextToSpeech] chunk queue with
 * [MediaSessionCompat], MediaStyle notification controls, AudioFocus handling,
 * ACTION_AUDIO_BECOMING_NOISY pause, native sleep timer, and Private Vault
 * lock-screen metadata masking.
 */
class PaperclipTtsService : Service(), TextToSpeech.OnInitListener {

  data class PlaybackSnapshot(
    val articleId: String?,
    val isPlaying: Boolean,
    val status: String,
    val chunkIndex: Int,
    val totalChunks: Int,
    val rate: Float,
    val voiceId: String?,
    val sleepTimerMode: String,
    val sleepTimerRemainingMs: Long?,
    val previewingVoiceId: String?,
    val reason: String? = null
  )

  interface EventListener {
    fun onStateChanged(snapshot: PlaybackSnapshot)
    fun onChunkChanged(articleId: String?, chunkIndex: Int, totalChunks: Int)
    fun onError(articleId: String?, message: String)
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val utteranceToken = AtomicLong(0L)
  private val coverLoadGen = AtomicLong(0L)
  private val coverExecutor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "PaperclipTtsCover").apply { isDaemon = true }
  }

  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private var pendingSpeakAfterInit = false

  private var mediaSession: MediaSessionCompat? = null
  private var audioManager: AudioManager? = null
  private var focusRequest: AudioFocusRequest? = null
  private var hasAudioFocus = false
  private var pausedByTransientFocusLoss = false
  private var noisyReceiverRegistered = false

  private var articleId: String? = null
  private var title: String = "Paperclip"
  private var domain: String = "Paperclip"
  private var coverUrl: String? = null
  private var coverBitmap: Bitmap? = null
  private var fallbackArtwork: Bitmap? = null
  private var isPrivate: Boolean = false
  private var chunks: List<String> = emptyList()
  private var chunkWordOffsets: IntArray = IntArray(0)
  private var totalWords: Int = 0
  private var currentIndex: Int = 0
  private var rate: Float = 1.0f
  private var voiceId: String? = null
  private var isPlaying: Boolean = false
  private var isForeground: Boolean = false

  private var isPreviewMode: Boolean = false
  private var previewText: String = ""
  private var previewVoiceId: String? = null
  private var activePreviewId: String? = null

  private var sleepTimerMode: String = "off"
  private var sleepDeadlineElapsedMs: Long? = null

  private val sleepRunnable = Runnable {
    if (sleepTimerMode == "off" || sleepTimerMode == "end") {
      return@Runnable
    }
    sleepTimerMode = "off"
    sleepDeadlineElapsedMs = null
    pausedByTransientFocusLoss = false
    pauseInternal(reason = "sleep_timer")
  }

  private val audioFocusChangeListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
    mainHandler.post {
      when (focusChange) {
        AudioManager.AUDIOFOCUS_LOSS -> {
          hasAudioFocus = false
          pausedByTransientFocusLoss = false
          if (isPlaying || isPreviewMode) {
            pauseInternal(reason = "audio_focus_loss", abandonFocus = true)
          }
        }
        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,
        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> {
          if (isPlaying) {
            pausedByTransientFocusLoss = true
            pauseInternal(reason = "audio_focus_transient", abandonFocus = false)
          } else if (isPreviewMode) {
            stopPreviewInternal()
          }
        }
        AudioManager.AUDIOFOCUS_GAIN -> {
          hasAudioFocus = true
          if (pausedByTransientFocusLoss && !isPlaying && chunks.isNotEmpty()) {
            pausedByTransientFocusLoss = false
            resumeInternal()
          }
        }
      }
    }
  }

  private val becomingNoisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) {
        mainHandler.post {
          if (isPlaying || isPreviewMode) {
            pausedByTransientFocusLoss = false
            pauseInternal(reason = "becoming_noisy")
          }
        }
      }
    }
  }

  private val mediaSessionCallback = object : MediaSessionCompat.Callback() {
    override fun onPlay() {
      resumeInternal()
    }

    override fun onPause() {
      pausedByTransientFocusLoss = false
      pauseInternal(reason = "media_session")
    }

    override fun onSkipToNext() {
      seekToChunkInternal(currentIndex + 1)
    }

    override fun onSkipToPrevious() {
      seekToChunkInternal(currentIndex - 1)
    }

    override fun onStop() {
      stopAndTeardownInternal(reason = "stopped")
    }

    override fun onSeekTo(pos: Long) {
      val durationMs = estimatedDurationMs()
      if (durationMs <= 0L || chunks.isEmpty()) {
        return
      }
      val fraction = (pos.toDouble() / durationMs.toDouble()).coerceIn(0.0, 1.0)
      val targetIndex = (fraction * max(1, chunks.size - 1)).roundToInt()
        .coerceIn(0, chunks.lastIndex)
      seekToChunkInternal(targetIndex)
    }
  }

  override fun onCreate() {
    super.onCreate()
    activeInstance = this
    audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    createNotificationChannel()
    fallbackArtwork = loadFallbackArtwork()

    mediaSession = MediaSessionCompat(this, "PaperclipTtsSession").apply {
      setCallback(mediaSessionCallback)
      setMediaButtonReceiver(buildServicePendingIntent(ACTION_TOGGLE, 10))
      isActive = true
    }

    initTts()
  }

  private fun initTts() {
    tts = TextToSpeech(applicationContext, this)
  }

  override fun onInit(status: Int) {
    mainHandler.post {
      if (status != TextToSpeech.SUCCESS) {
        ttsReady = false
        emitError("Android Text-to-Speech failed to initialize.")
        isPlaying = false
        isPreviewMode = false
        activePreviewId = null
        emitState("error", reason = "tts_init_failed")
        return@post
      }

      ttsReady = true
      val engine = tts ?: return@post
      engine.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {
          val expected = currentUtteranceId()
          if (utteranceId != expected) return
          mainHandler.post {
            if (utteranceId != currentUtteranceId()) return@post
            if (!isPreviewMode) {
              updateMediaSessionAndNotification()
            }
          }
        }

        override fun onDone(utteranceId: String?) {
          val expected = currentUtteranceId()
          if (utteranceId != expected) return
          mainHandler.post {
            if (utteranceId != currentUtteranceId()) return@post
            handleUtteranceDone()
          }
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) {
          val expected = currentUtteranceId()
          if (utteranceId != expected) return
          mainHandler.post {
            if (utteranceId != currentUtteranceId()) return@post
            handleUtteranceError("Speech synthesis error.")
          }
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
          val expected = currentUtteranceId()
          if (utteranceId != expected) return
          mainHandler.post {
            if (utteranceId != currentUtteranceId()) return@post
            handleUtteranceError("Speech synthesis error ($errorCode).")
          }
        }
      })

      applyRateAndVoiceToEngine()

      if (pendingSpeakAfterInit) {
        pendingSpeakAfterInit = false
        if (isPreviewMode) {
          speakPreviewInternal()
        } else if (isPlaying && chunks.isNotEmpty()) {
          speakCurrentChunkInternal()
        }
      }
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Always promote immediately to satisfy Android 12/14+ foreground timing rules.
    promoteToForeground(buildNotification())

    when (intent?.action) {
      ACTION_PLAY -> resumeInternal()
      ACTION_PAUSE -> {
        pausedByTransientFocusLoss = false
        pauseInternal(reason = "notification_pause")
      }
      ACTION_TOGGLE -> {
        if (isPlaying) {
          pausedByTransientFocusLoss = false
          pauseInternal(reason = "notification_toggle")
        } else {
          resumeInternal()
        }
      }
      ACTION_PREV -> seekToChunkInternal(currentIndex - 1)
      ACTION_NEXT -> seekToChunkInternal(currentIndex + 1)
      ACTION_STOP -> stopAndTeardownInternal(reason = "notification_stop")
      ACTION_PREPARE -> {
        // Pending payload already applied via companion handoff before startForegroundService.
        val payload = consumePendingStartPayload()
        if (payload != null) {
          applyStartPayload(payload)
        } else if (!isPlaying && !isPreviewMode && chunks.isEmpty()) {
          // Nothing to play; retire cleanly instead of lingering.
          stopAndTeardownInternal(reason = "empty")
        }
      }
      else -> {
        if (!isPlaying && !isPreviewMode && chunks.isEmpty()) {
          stopAndTeardownInternal(reason = "empty")
        }
      }
    }

    return START_NOT_STICKY
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onDestroy() {
    mainHandler.removeCallbacks(sleepRunnable)
    utteranceToken.incrementAndGet()
    coverLoadGen.incrementAndGet()
    unregisterNoisyReceiver()
    abandonAudioFocus()
    try {
      tts?.stop()
      tts?.shutdown()
    } catch (_: Throwable) {
    }
    tts = null
    ttsReady = false
    try {
      mediaSession?.isActive = false
      mediaSession?.release()
    } catch (_: Throwable) {
    }
    mediaSession = null
    coverExecutor.shutdownNow()
    coverBitmap = null
    if (activeInstance === this) {
      activeInstance = null
    }
    super.onDestroy()
  }

  // --- Public commands invoked on main thread by PaperclipTtsModule ---

  fun applyStartPayload(payload: StartPayload) {
    mainHandler.post {
      isPreviewMode = false
      activePreviewId = null
      pausedByTransientFocusLoss = false
      utteranceToken.incrementAndGet()

      articleId = payload.articleId
      title = payload.title.ifBlank { "Paperclip" }
      domain = payload.domain.ifBlank { "Paperclip" }
      isPrivate = payload.isPrivate
      chunks = payload.chunks
      recomputeWordOffsets()
      currentIndex = if (chunks.isEmpty()) 0 else payload.startIndex.coerceIn(0, chunks.lastIndex)
      rate = payload.rate.coerceIn(0.5f, 2.5f)
      voiceId = payload.voiceId?.takeIf { it.isNotBlank() }

      val nextCover = if (isPrivate) null else payload.coverUrl?.takeIf { it.isNotBlank() }
      if (nextCover != coverUrl || isPrivate) {
        coverUrl = nextCover
        coverBitmap = null
        coverLoadGen.incrementAndGet()
        if (nextCover != null) {
          loadCoverAsync(nextCover, coverLoadGen.get())
        }
      }

      applyRateAndVoiceToEngine()

      if (payload.autoStart && chunks.isNotEmpty()) {
        startPlaybackInternal()
      } else {
        isPlaying = false
        updateMediaSessionAndNotification()
        emitState("paused", reason = "loaded")
      }
    }
  }

  fun resumeFromModule() {
    mainHandler.post { resumeInternal() }
  }

  fun pauseFromModule() {
    mainHandler.post {
      pausedByTransientFocusLoss = false
      pauseInternal(reason = "js_pause")
    }
  }

  fun stopFromModule() {
    mainHandler.post {
      stopAndTeardownInternal(reason = "stopped")
    }
  }

  fun seekToChunkFromModule(index: Int) {
    mainHandler.post { seekToChunkInternal(index) }
  }

  fun setRateFromModule(nextRate: Float) {
    mainHandler.post {
      val clamped = nextRate.coerceIn(0.5f, 2.5f)
      rate = clamped
      applyRateAndVoiceToEngine()
      if (isPlaying && chunks.isNotEmpty()) {
        utteranceToken.incrementAndGet()
        speakCurrentChunkInternal()
      } else {
        updateMediaSessionAndNotification()
      }
      emitState(currentStatusString(), reason = "rate_changed")
    }
  }

  fun setVoiceFromModule(nextVoiceId: String?) {
    mainHandler.post {
      voiceId = nextVoiceId?.takeIf { it.isNotBlank() }
      applyRateAndVoiceToEngine()
      if (isPlaying && chunks.isNotEmpty()) {
        utteranceToken.incrementAndGet()
        speakCurrentChunkInternal()
      }
      emitState(currentStatusString(), reason = "voice_changed")
    }
  }

  fun setSleepTimerFromModule(mode: String, durationMs: Long?) {
    mainHandler.post {
      mainHandler.removeCallbacks(sleepRunnable)
      sleepTimerMode = mode
      if (mode != "off" && mode != "end" && durationMs != null && durationMs > 0L) {
        sleepDeadlineElapsedMs = SystemClock.elapsedRealtime() + durationMs
        mainHandler.postDelayed(sleepRunnable, durationMs)
      } else {
        sleepDeadlineElapsedMs = null
      }
      emitState(currentStatusString(), reason = "sleep_timer_changed")
    }
  }

  fun previewVoiceFromModule(sampleText: String, targetVoiceId: String?, targetRate: Float) {
    mainHandler.post {
      if (isPlaying) {
        pausedByTransientFocusLoss = false
        pauseInternal(reason = "voice_preview", abandonFocus = false)
      }
      utteranceToken.incrementAndGet()
      isPreviewMode = true
      previewText = sampleText
      previewVoiceId = targetVoiceId?.takeIf { it.isNotBlank() }
      activePreviewId = previewVoiceId ?: "__default__"
      rate = targetRate.coerceIn(0.5f, 2.5f)

      if (!requestAudioFocus()) {
        isPreviewMode = false
        activePreviewId = null
        emitState(currentStatusString(), reason = "preview_focus_denied")
        return@post
      }
      registerNoisyReceiver()
      speakPreviewInternal()
      emitState(currentStatusString(), reason = "preview_started")
    }
  }

  fun getAvailableVoicesList(): List<Voice> {
    val engine = tts ?: return emptyList()
    return try {
      engine.voices?.toList() ?: emptyList()
    } catch (_: Throwable) {
      emptyList()
    }
  }

  fun buildSnapshot(statusOverride: String? = null, reason: String? = null): PlaybackSnapshot {
    val remaining = sleepDeadlineElapsedMs?.let { deadline ->
      max(0L, deadline - SystemClock.elapsedRealtime())
    }
    return PlaybackSnapshot(
      articleId = articleId,
      isPlaying = isPlaying,
      status = statusOverride ?: currentStatusString(),
      chunkIndex = currentIndex,
      totalChunks = chunks.size,
      rate = rate,
      voiceId = voiceId,
      sleepTimerMode = sleepTimerMode,
      sleepTimerRemainingMs = remaining,
      previewingVoiceId = activePreviewId,
      reason = reason
    )
  }

  // --- Internal playback transitions (always called on mainHandler) ---

  private fun startPlaybackInternal() {
    if (chunks.isEmpty()) return
    isPreviewMode = false
    activePreviewId = null

    if (!requestAudioFocus()) {
      isPlaying = false
      updateMediaSessionAndNotification()
      emitState("paused", reason = "audio_focus_denied")
      return
    }

    isPlaying = true
    registerNoisyReceiver()
    promoteToForeground(buildNotification())
    speakCurrentChunkInternal()
    emitChunkChanged()
    emitState("playing", reason = "started")
  }

  private fun resumeInternal() {
    if (chunks.isEmpty()) return
    isPreviewMode = false
    activePreviewId = null
    pausedByTransientFocusLoss = false

    if (currentIndex >= chunks.size) {
      currentIndex = 0
    }
    startPlaybackInternal()
  }

  private fun pauseInternal(reason: String, abandonFocus: Boolean = true) {
    utteranceToken.incrementAndGet()
    isPlaying = false
    isPreviewMode = false
    activePreviewId = null
    try {
      tts?.stop()
    } catch (_: Throwable) {
    }
    unregisterNoisyReceiver()
    if (abandonFocus) {
      abandonAudioFocus()
    }
    updateMediaSessionAndNotification()
    if (isForeground) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        stopForeground(STOP_FOREGROUND_DETACH)
      } else {
        @Suppress("DEPRECATION")
        stopForeground(false)
      }
      isForeground = false
    }
    emitState("paused", reason = reason)
  }

  private fun stopPreviewInternal() {
    utteranceToken.incrementAndGet()
    isPreviewMode = false
    activePreviewId = null
    try {
      tts?.stop()
    } catch (_: Throwable) {
    }
    if (!isPlaying) {
      unregisterNoisyReceiver()
    }
    emitState(currentStatusString(), reason = "preview_stopped")
  }

  private fun seekToChunkInternal(index: Int) {
    if (chunks.isEmpty()) return
    val target = index.coerceIn(0, chunks.lastIndex)
    currentIndex = target
    utteranceToken.incrementAndGet()
    emitChunkChanged()
    if (isPlaying) {
      speakCurrentChunkInternal()
    } else {
      updateMediaSessionAndNotification()
    }
    emitState(currentStatusString(), reason = "seek")
  }

  private fun stopAndTeardownInternal(reason: String) {
    mainHandler.removeCallbacks(sleepRunnable)
    sleepTimerMode = "off"
    sleepDeadlineElapsedMs = null
    pausedByTransientFocusLoss = false
    utteranceToken.incrementAndGet()
    isPlaying = false
    isPreviewMode = false
    activePreviewId = null
    try {
      tts?.stop()
    } catch (_: Throwable) {
    }
    unregisterNoisyReceiver()
    abandonAudioFocus()
    updateMediaSessionPlaybackState(PlaybackStateCompat.STATE_STOPPED)
    emitState("stopped", reason = reason)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    isForeground = false
    stopSelf()
  }

  private fun speakCurrentChunkInternal() {
    if (!ttsReady) {
      pendingSpeakAfterInit = true
      return
    }
    val engine = tts ?: return
    if (chunks.isEmpty() || currentIndex !in chunks.indices) {
      handleArticleCompleted()
      return
    }
    val text = chunks[currentIndex].trim()
    if (text.isEmpty()) {
      handleUtteranceDone()
      return
    }

    applyRateAndVoiceToEngine()
    val token = utteranceToken.incrementAndGet()
    val utteranceId = "$UTTERANCE_PREFIX$token"
    val params = Bundle().apply {
      putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId)
    }
    updateMediaSessionAndNotification()
    val result = try {
      engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId)
    } catch (_: Throwable) {
      TextToSpeech.ERROR
    }
    if (result == TextToSpeech.ERROR) {
      handleUtteranceError("Android TTS rejected utterance.")
    }
  }

  private fun speakPreviewInternal() {
    if (!ttsReady) {
      pendingSpeakAfterInit = true
      return
    }
    val engine = tts ?: return
    try {
      engine.setSpeechRate(rate)
      val targetVoice = resolveVoice(engine, previewVoiceId)
      if (targetVoice != null) {
        engine.voice = targetVoice
      }
    } catch (_: Throwable) {
    }
    val token = utteranceToken.incrementAndGet()
    val utteranceId = "$UTTERANCE_PREFIX$token"
    val params = Bundle().apply {
      putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId)
    }
    val result = try {
      engine.speak(previewText, TextToSpeech.QUEUE_FLUSH, params, utteranceId)
    } catch (_: Throwable) {
      TextToSpeech.ERROR
    }
    if (result == TextToSpeech.ERROR) {
      isPreviewMode = false
      activePreviewId = null
      emitState(currentStatusString(), reason = "preview_error")
    }
  }

  private fun handleUtteranceDone() {
    if (isPreviewMode) {
      isPreviewMode = false
      activePreviewId = null
      if (!isPlaying) {
        unregisterNoisyReceiver()
        abandonAudioFocus()
      }
      applyRateAndVoiceToEngine()
      emitState(currentStatusString(), reason = "preview_done")
      return
    }

    if (!isPlaying) return

    if (sleepTimerMode == "end" && currentIndex >= chunks.lastIndex) {
      mainHandler.removeCallbacks(sleepRunnable)
      sleepTimerMode = "off"
      sleepDeadlineElapsedMs = null
      handleArticleCompleted(reason = "sleep_timer_end")
      return
    }

    if (currentIndex + 1 < chunks.size) {
      currentIndex += 1
      emitChunkChanged()
      speakCurrentChunkInternal()
    } else {
      handleArticleCompleted()
    }
  }

  private fun handleArticleCompleted(reason: String = "completed") {
    mainHandler.removeCallbacks(sleepRunnable)
    if (sleepTimerMode == "end") {
      sleepTimerMode = "off"
      sleepDeadlineElapsedMs = null
    }
    utteranceToken.incrementAndGet()
    isPlaying = false
    pausedByTransientFocusLoss = false
    unregisterNoisyReceiver()
    abandonAudioFocus()
    updateMediaSessionPlaybackState(PlaybackStateCompat.STATE_STOPPED)
    emitState("completed", reason = reason)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    isForeground = false
    stopSelf()
  }

  private fun handleUtteranceError(message: String) {
    if (isPreviewMode) {
      isPreviewMode = false
      activePreviewId = null
      emitState(currentStatusString(), reason = "preview_error")
      return
    }
    utteranceToken.incrementAndGet()
    isPlaying = false
    pausedByTransientFocusLoss = false
    unregisterNoisyReceiver()
    abandonAudioFocus()
    updateMediaSessionAndNotification()
    emitError(message)
    emitState("error", reason = "tts_error")
  }

  private fun applyRateAndVoiceToEngine() {
    val engine = tts ?: return
    try {
      engine.setSpeechRate(rate)
      val matched = resolveVoice(engine, voiceId)
      if (matched != null) {
        engine.voice = matched
      } else if (voiceId == null && engine.defaultVoice != null) {
        engine.voice = engine.defaultVoice
      }
    } catch (_: Throwable) {
    }
  }

  private fun resolveVoice(engine: TextToSpeech, targetId: String?): Voice? {
    if (targetId.isNullOrBlank()) return null
    return try {
      engine.voices?.firstOrNull { it.name == targetId }
    } catch (_: Throwable) {
      null
    }
  }

  private fun currentUtteranceId(): String = "$UTTERANCE_PREFIX${utteranceToken.get()}"

  private fun currentStatusString(): String = if (isPlaying) "playing" else "paused"

  // --- Audio Focus & Noisy Receiver ---

  private fun requestAudioFocus(): Boolean {
    val am = audioManager ?: return false
    if (hasAudioFocus) return true

    val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val req = focusRequest ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
        )
        .setOnAudioFocusChangeListener(audioFocusChangeListener, mainHandler)
        .setWillPauseWhenDucked(true)
        .build()
        .also { focusRequest = it }
      am.requestAudioFocus(req)
    } else {
      @Suppress("DEPRECATION")
      am.requestAudioFocus(
        audioFocusChangeListener,
        AudioManager.STREAM_MUSIC,
        AudioManager.AUDIOFOCUS_GAIN
      )
    }
    hasAudioFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    return hasAudioFocus
  }

  private fun abandonAudioFocus() {
    val am = audioManager ?: return
    if (!hasAudioFocus && focusRequest == null) return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        focusRequest?.let { am.abandonAudioFocusRequest(it) }
      } else {
        @Suppress("DEPRECATION")
        am.abandonAudioFocus(audioFocusChangeListener)
      }
    } catch (_: Throwable) {
    }
    hasAudioFocus = false
  }

  private fun registerNoisyReceiver() {
    if (noisyReceiverRegistered) return
    try {
      registerReceiver(becomingNoisyReceiver, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
      noisyReceiverRegistered = true
    } catch (_: Throwable) {
    }
  }

  private fun unregisterNoisyReceiver() {
    if (!noisyReceiverRegistered) return
    try {
      unregisterReceiver(becomingNoisyReceiver)
    } catch (_: Throwable) {
    }
    noisyReceiverRegistered = false
  }

  // --- MediaSession & Notification ---

  private fun recomputeWordOffsets() {
    val offsets = IntArray(chunks.size)
    var running = 0
    for (i in chunks.indices) {
      offsets[i] = running
      val words = chunks[i].trim().split(Regex("\\s+")).count { it.isNotEmpty() }
      running += max(1, words)
    }
    chunkWordOffsets = offsets
    totalWords = max(1, running)
  }

  private fun estimatedDurationMs(): Long {
    val wordsPerSec = (170.0 / 60.0) * max(0.5, rate.toDouble())
    return ((totalWords.toDouble() / wordsPerSec) * 1000.0).toLong().coerceAtLeast(1000L)
  }

  private fun estimatedPositionMs(): Long {
    if (chunks.isEmpty()) return 0L
    val wordsSoFar = chunkWordOffsets.getOrElse(currentIndex) { 0 }.toDouble()
    val wordsPerSec = (170.0 / 60.0) * max(0.5, rate.toDouble())
    return ((wordsSoFar / wordsPerSec) * 1000.0).toLong().coerceIn(0L, estimatedDurationMs())
  }

  private fun updateMediaSessionPlaybackState(stateCode: Int) {
    val session = mediaSession ?: return
    val actions =
      PlaybackStateCompat.ACTION_PLAY or
        PlaybackStateCompat.ACTION_PAUSE or
        PlaybackStateCompat.ACTION_PLAY_PAUSE or
        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
        PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
        PlaybackStateCompat.ACTION_STOP or
        PlaybackStateCompat.ACTION_SEEK_TO

    val playbackSpeed = if (stateCode == PlaybackStateCompat.STATE_PLAYING) rate else 0f
    val state = PlaybackStateCompat.Builder()
      .setActions(actions)
      .setState(stateCode, estimatedPositionMs(), playbackSpeed, SystemClock.elapsedRealtime())
      .build()
    session.setPlaybackState(state)
  }

  private fun updateMediaSessionAndNotification() {
    val session = mediaSession ?: return
    val displayTitle = if (isPrivate) "Private article" else title
    val displayArtist = if (isPrivate) "Paperclip" else domain
    val artwork: Bitmap? = if (isPrivate) null else (coverBitmap ?: fallbackArtwork)

    val metadata = MediaMetadataCompat.Builder()
      .putString(MediaMetadataCompat.METADATA_KEY_TITLE, displayTitle)
      .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, displayArtist)
      .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, "Paperclip")
      .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, estimatedDurationMs())
      .apply {
        if (artwork != null) {
          putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, artwork)
        } else {
          putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, null)
          putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, null)
        }
      }
      .build()
    session.setMetadata(metadata)

    updateMediaSessionPlaybackState(
      if (isPlaying) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED
    )

    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.notify(NOTIFICATION_ID, buildNotification())
  }

  private fun buildNotification(): Notification {
    val displayTitle = if (isPrivate) "Private article" else title
    val displaySubtitle = if (isPrivate) "Paperclip" else domain
    val largeIcon: Bitmap? = if (isPrivate) null else (coverBitmap ?: fallbackArtwork)

    val contentIntent = PendingIntent.getActivity(
      this,
      1,
      Intent(this, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      },
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val prevIntent = buildServicePendingIntent(ACTION_PREV, 2)
    val playPauseIntent = buildServicePendingIntent(if (isPlaying) ACTION_PAUSE else ACTION_PLAY, 3)
    val nextIntent = buildServicePendingIntent(ACTION_NEXT, 4)
    val stopIntent = buildServicePendingIntent(ACTION_STOP, 5)

    val mediaStyle = MediaNotificationCompat.MediaStyle()
      .setShowActionsInCompactView(0, 1, 2)
    val sessionToken = mediaSession?.sessionToken
    if (sessionToken != null) {
      mediaStyle.setMediaSession(sessionToken)
    }

    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.mipmap.ic_launcher_monochrome)
      .setContentTitle(displayTitle)
      .setContentText(displaySubtitle)
      .setContentIntent(contentIntent)
      .setDeleteIntent(stopIntent)
      .setOngoing(isPlaying)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setVisibility(
        if (isPrivate) NotificationCompat.VISIBILITY_PRIVATE else NotificationCompat.VISIBILITY_PUBLIC
      )
      .setStyle(mediaStyle)
      .addAction(
        android.R.drawable.ic_media_previous,
        "Previous",
        prevIntent
      )
      .addAction(
        if (isPlaying) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play,
        if (isPlaying) "Pause" else "Play",
        playPauseIntent
      )
      .addAction(
        android.R.drawable.ic_media_next,
        "Next",
        nextIntent
      )
      .addAction(
        android.R.drawable.ic_menu_close_clear_cancel,
        "Close",
        stopIntent
      )

    if (largeIcon != null) {
      builder.setLargeIcon(largeIcon)
    }

    if (isPrivate) {
      val publicNotification = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.mipmap.ic_launcher_monochrome)
        .setContentTitle("Private article")
        .setContentText("Paperclip")
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setShowWhen(false)
        .build()
      builder.setPublicVersion(publicNotification)
    }

    return builder.build()
  }

  private fun buildServicePendingIntent(action: String, requestCode: Int): PendingIntent {
    val intent = Intent(this, PaperclipTtsService::class.java).apply { this.action = action }
    return PendingIntent.getService(
      this,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun promoteToForeground(notification: Notification) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(
          NOTIFICATION_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
        )
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
      isForeground = true
    } catch (_: Throwable) {
      isForeground = false
    }
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Reading aloud",
      NotificationManager.IMPORTANCE_LOW
    ).apply {
      description = "Playback controls for Paperclip articles read aloud."
      setSound(null, null)
      enableVibration(false)
      setShowBadge(false)
    }
    manager.createNotificationChannel(channel)
  }

  private fun loadFallbackArtwork(): Bitmap? {
    return try {
      BitmapFactory.decodeResource(resources, R.mipmap.ic_launcher)
    } catch (_: Throwable) {
      null
    }
  }

  private fun loadCoverAsync(urlString: String, generation: Long) {
    coverExecutor.execute {
      val bitmap = decodeDownsampledCover(urlString, MAX_COVER_PX) ?: return@execute
      mainHandler.post {
        if (isPrivate || generation != coverLoadGen.get() || urlString != coverUrl) {
          return@post
        }
        coverBitmap = bitmap
        updateMediaSessionAndNotification()
      }
    }
  }

  private fun decodeDownsampledCover(rawUrl: String, maxSize: Int): Bitmap? {
    return try {
      val parsed = Uri.parse(rawUrl)
      val scheme = parsed.scheme?.lowercase() ?: return null
      val bytes = when (scheme) {
        "file" -> contentResolver.openInputStream(parsed)?.use { it.readBytes() }
        "http", "https" -> {
          val conn = (URL(rawUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 5000
            readTimeout = 5000
            instanceFollowRedirects = true
          }
          try {
            if (conn.responseCode in 200..299) {
              conn.inputStream.use { stream: InputStream -> stream.readBytes() }
            } else {
              null
            }
          } finally {
            conn.disconnect()
          }
        }
        else -> null
      } ?: return null

      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

      var sampleSize = 1
      while (bounds.outWidth / sampleSize > maxSize || bounds.outHeight / sampleSize > maxSize) {
        sampleSize *= 2
      }
      val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
    } catch (_: Throwable) {
      null
    }
  }

  // --- Event emitters (null-safe when ReactContext is inactive) ---

  private fun emitState(status: String, reason: String? = null) {
    eventListener?.onStateChanged(buildSnapshot(statusOverride = status, reason = reason))
  }

  private fun emitChunkChanged() {
    eventListener?.onChunkChanged(articleId, currentIndex, chunks.size)
  }

  private fun emitError(message: String) {
    eventListener?.onError(articleId, message)
  }

  // --- Companion handoff ---

  data class StartPayload(
    val articleId: String,
    val title: String,
    val domain: String,
    val coverUrl: String?,
    val isPrivate: Boolean,
    val chunks: List<String>,
    val startIndex: Int,
    val rate: Float,
    val voiceId: String?,
    val autoStart: Boolean
  )

  companion object {
    const val CHANNEL_ID = "paperclip_tts_playback"
    const val NOTIFICATION_ID = 4401
    private const val UTTERANCE_PREFIX = "paperclip_tts_"
    private const val MAX_COVER_PX = 256

    const val ACTION_PREPARE = "com.arkp.paperclip.tts.PREPARE"
    const val ACTION_PLAY = "com.arkp.paperclip.tts.PLAY"
    const val ACTION_PAUSE = "com.arkp.paperclip.tts.PAUSE"
    const val ACTION_TOGGLE = "com.arkp.paperclip.tts.TOGGLE"
    const val ACTION_PREV = "com.arkp.paperclip.tts.PREV"
    const val ACTION_NEXT = "com.arkp.paperclip.tts.NEXT"
    const val ACTION_STOP = "com.arkp.paperclip.tts.STOP"

    @Volatile
    var activeInstance: PaperclipTtsService? = null
      private set

    @Volatile
    private var eventListener: EventListener? = null

    @Volatile
    private var pendingStartPayload: StartPayload? = null

    fun setEventListener(listener: EventListener?) {
      eventListener = listener
    }

    fun stageStartPayload(payload: StartPayload) {
      pendingStartPayload = payload
    }

    fun consumePendingStartPayload(): StartPayload? {
      val value = pendingStartPayload
      pendingStartPayload = null
      return value
    }

    fun currentSnapshot(): PlaybackSnapshot {
      return activeInstance?.buildSnapshot() ?: PlaybackSnapshot(
        articleId = null,
        isPlaying = false,
        status = "idle",
        chunkIndex = 0,
        totalChunks = 0,
        rate = 1.0f,
        voiceId = null,
        sleepTimerMode = "off",
        sleepTimerRemainingMs = null,
        previewingVoiceId = null
      )
    }
  }
}
