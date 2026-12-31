package com.arkp.paperclip

import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * React Native bridge exposing [PaperclipTtsService] controls, native Android
 * [TextToSpeech] voice discovery, and playback-state rehydration to JS.
 */
class PaperclipTtsModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext),
  LifecycleEventListener,
  PaperclipTtsService.EventListener {

  private val mainHandler = Handler(Looper.getMainLooper())
  private var voiceQueryTts: TextToSpeech? = null
  private var voiceQueryReady = false
  private val pendingVoicePromises = mutableListOf<Promise>()

  init {
    reactContext.addLifecycleEventListener(this)
    PaperclipTtsService.setEventListener(this)
  }

  override fun getName(): String = NAME

  override fun onHostResume() {
    PaperclipTtsService.setEventListener(this)
  }

  override fun onHostPause() {
    // Keep listener registered; emitSafely checks hasActiveReactInstance.
  }

  override fun onHostDestroy() {
    // Do NOT stop foreground playback service here; only detach JS listener.
  }

  override fun invalidate() {
    PaperclipTtsService.setEventListener(null)
    reactContext.removeLifecycleEventListener(this)
    mainHandler.post {
      pendingVoicePromises.forEach { it.resolve(Arguments.createArray()) }
      pendingVoicePromises.clear()
      try {
        voiceQueryTts?.shutdown()
      } catch (_: Throwable) {
      }
      voiceQueryTts = null
      voiceQueryReady = false
    }
    super.invalidate()
  }

  // Required by NativeEventEmitter on RN.
  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Double) {}

  @ReactMethod
  fun playArticle(config: ReadableMap) {
    val articleId = config.getString("articleId") ?: return
    val title = config.getString("title") ?: "Paperclip"
    val domain = config.getString("domain") ?: "Paperclip"
    val coverUrl = if (config.hasKey("coverUrl") && !config.isNull("coverUrl")) {
      config.getString("coverUrl")
    } else {
      null
    }
    val isPrivate = config.hasKey("isPrivate") && config.getBoolean("isPrivate")
    val chunksArray = if (config.hasKey("chunks") && !config.isNull("chunks")) {
      config.getArray("chunks")
    } else {
      null
    }
    val chunks = buildList {
      if (chunksArray != null) {
        for (i in 0 until chunksArray.size()) {
          val text = chunksArray.getString(i) ?: ""
          add(text)
        }
      }
    }
    val startIndex = if (config.hasKey("startIndex")) config.getInt("startIndex") else 0
    val rate = if (config.hasKey("rate")) config.getDouble("rate").toFloat() else 1.0f
    val voiceId = if (config.hasKey("voiceId") && !config.isNull("voiceId")) {
      config.getString("voiceId")
    } else {
      null
    }
    val autoStart = if (config.hasKey("autoStart")) config.getBoolean("autoStart") else true

    val payload = PaperclipTtsService.StartPayload(
      articleId = articleId,
      title = title,
      domain = domain,
      coverUrl = coverUrl,
      isPrivate = isPrivate,
      chunks = chunks,
      startIndex = startIndex,
      rate = rate,
      voiceId = voiceId,
      autoStart = autoStart
    )

    val running = PaperclipTtsService.activeInstance
    if (running != null) {
      running.applyStartPayload(payload)
      return
    }
    PaperclipTtsService.stageStartPayload(payload)
    val intent = Intent(reactContext, PaperclipTtsService::class.java).apply {
      action = PaperclipTtsService.ACTION_PREPARE
    }
    ContextCompat.startForegroundService(reactContext, intent)
  }

  @ReactMethod
  fun pause() {
    PaperclipTtsService.activeInstance?.pauseFromModule()
  }

  @ReactMethod
  fun resume() {
    val running = PaperclipTtsService.activeInstance
    if (running != null) {
      running.resumeFromModule()
      return
    }
    val intent = Intent(reactContext, PaperclipTtsService::class.java).apply {
      action = PaperclipTtsService.ACTION_PLAY
    }
    ContextCompat.startForegroundService(reactContext, intent)
  }

  @ReactMethod
  fun stop() {
    PaperclipTtsService.activeInstance?.stopFromModule()
  }

  @ReactMethod
  fun seekToChunk(index: Int) {
    PaperclipTtsService.activeInstance?.seekToChunkFromModule(index)
  }

  @ReactMethod
  fun setRate(rate: Double) {
    PaperclipTtsService.activeInstance?.setRateFromModule(rate.toFloat())
  }

  @ReactMethod
  fun setVoice(voiceId: String?) {
    PaperclipTtsService.activeInstance?.setVoiceFromModule(voiceId)
  }

  @ReactMethod
  fun setSleepTimer(mode: String, durationMs: Double) {
    val duration = if (durationMs > 0.0) durationMs.toLong() else null
    PaperclipTtsService.activeInstance?.setSleepTimerFromModule(mode, duration)
  }

  @ReactMethod
  fun previewVoice(sampleText: String, voiceId: String?, rate: Double) {
    val running = PaperclipTtsService.activeInstance
    if (running != null) {
      running.previewVoiceFromModule(sampleText, voiceId, rate.toFloat())
      return
    }
    // Lightweight one-shot preview without launching a persistent foreground notification.
    mainHandler.post {
      ensureVoiceQueryTts { engine ->
        if (engine == null) {
          emitStateMap(PaperclipTtsService.currentSnapshot())
          return@ensureVoiceQueryTts
        }
        try {
          engine.setSpeechRate(rate.toFloat().coerceIn(0.5f, 2.5f))
          val matched = if (!voiceId.isNullOrBlank()) {
            engine.voices?.firstOrNull { it.name == voiceId }
          } else {
            engine.defaultVoice
          }
          if (matched != null) {
            engine.voice = matched
          }
          engine.speak(sampleText, TextToSpeech.QUEUE_FLUSH, null, "paperclip_preview")
        } catch (_: Throwable) {
        }
      }
    }
  }

  @ReactMethod
  fun getVoices(promise: Promise) {
    val serviceVoices = PaperclipTtsService.activeInstance?.getAvailableVoicesList().orEmpty()
    if (serviceVoices.isNotEmpty()) {
      promise.resolve(mapVoicesToWritableArray(serviceVoices))
      return
    }

    mainHandler.post {
      if (voiceQueryReady && voiceQueryTts != null) {
        val list = try {
          voiceQueryTts?.voices?.toList().orEmpty()
        } catch (_: Throwable) {
          emptyList()
        }
        promise.resolve(mapVoicesToWritableArray(list))
        return@post
      }

      pendingVoicePromises.add(promise)
      if (voiceQueryTts == null) {
        voiceQueryTts = TextToSpeech(reactContext.applicationContext) { status ->
          mainHandler.post {
            voiceQueryReady = status == TextToSpeech.SUCCESS
            val list = if (voiceQueryReady) {
              try {
                voiceQueryTts?.voices?.toList().orEmpty()
              } catch (_: Throwable) {
                emptyList()
              }
            } else {
              emptyList()
            }
            val waiting = pendingVoicePromises.toList()
            pendingVoicePromises.clear()
            waiting.forEach { it.resolve(mapVoicesToWritableArray(list)) }
          }
        }
      }
    }
  }

  @ReactMethod
  fun getPlaybackState(promise: Promise) {
    promise.resolve(snapshotToMap(PaperclipTtsService.currentSnapshot()))
  }

  private fun ensureVoiceQueryTts(callback: (TextToSpeech?) -> Unit) {
    if (voiceQueryReady && voiceQueryTts != null) {
      callback(voiceQueryTts)
      return
    }
    voiceQueryTts = TextToSpeech(reactContext.applicationContext) { status ->
      mainHandler.post {
        voiceQueryReady = status == TextToSpeech.SUCCESS
        if (voiceQueryReady) {
          voiceQueryTts?.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) {
              if (utteranceId == "paperclip_preview") {
                mainHandler.post { emitStateMap(PaperclipTtsService.currentSnapshot()) }
              }
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
              if (utteranceId == "paperclip_preview") {
                mainHandler.post { emitStateMap(PaperclipTtsService.currentSnapshot()) }
              }
            }
          })
        }
        callback(if (voiceQueryReady) voiceQueryTts else null)
      }
    }
  }

  private fun mapVoicesToWritableArray(voices: List<Voice>) = Arguments.createArray().apply {
    for (voice in voices) {
      val map = Arguments.createMap().apply {
        putString("identifier", voice.name)
        putString("name", voice.name)
        putString("language", voice.locale?.toLanguageTag() ?: "")
        val quality = if (voice.quality >= Voice.QUALITY_HIGH) "Enhanced" else "Default"
        putString("quality", quality)
      }
      pushMap(map)
    }
  }

  private fun snapshotToMap(snapshot: PaperclipTtsService.PlaybackSnapshot): WritableMap {
    return Arguments.createMap().apply {
      if (snapshot.articleId != null) putString("articleId", snapshot.articleId) else putNull("articleId")
      putBoolean("isPlaying", snapshot.isPlaying)
      putString("status", snapshot.status)
      putInt("chunkIndex", snapshot.chunkIndex)
      putInt("totalChunks", snapshot.totalChunks)
      putDouble("rate", snapshot.rate.toDouble())
      if (snapshot.voiceId != null) putString("voiceId", snapshot.voiceId) else putNull("voiceId")
      putString("sleepTimerMode", snapshot.sleepTimerMode)
      if (snapshot.sleepTimerRemainingMs != null) {
        putDouble("sleepTimerRemainingMs", snapshot.sleepTimerRemainingMs.toDouble())
      } else {
        putNull("sleepTimerRemainingMs")
      }
      if (snapshot.previewingVoiceId != null) {
        putString("previewingVoiceId", snapshot.previewingVoiceId)
      } else {
        putNull("previewingVoiceId")
      }
      if (snapshot.reason != null) putString("reason", snapshot.reason) else putNull("reason")
    }
  }

  private fun emitStateMap(snapshot: PaperclipTtsService.PlaybackSnapshot) {
    emitSafely(EVENT_STATE, snapshotToMap(snapshot))
  }

  private fun emitSafely(eventName: String, payload: WritableMap) {
    try {
      if (!reactContext.hasActiveReactInstance()) {
        return
      }
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(eventName, payload)
    } catch (_: Throwable) {
      // Never crash background audio service if JS bridge is suspended or torn down.
    }
  }

  override fun onStateChanged(snapshot: PaperclipTtsService.PlaybackSnapshot) {
    emitStateMap(snapshot)
  }

  override fun onChunkChanged(articleId: String?, chunkIndex: Int, totalChunks: Int) {
    val map = Arguments.createMap().apply {
      if (articleId != null) putString("articleId", articleId) else putNull("articleId")
      putInt("chunkIndex", chunkIndex)
      putInt("totalChunks", totalChunks)
    }
    emitSafely(EVENT_CHUNK, map)
  }

  override fun onError(articleId: String?, message: String) {
    val map = Arguments.createMap().apply {
      if (articleId != null) putString("articleId", articleId) else putNull("articleId")
      putString("message", message)
    }
    emitSafely(EVENT_ERROR, map)
  }

  companion object {
    const val NAME = "PaperclipTts"
    const val EVENT_STATE = "paperclipTtsState"
    const val EVENT_CHUNK = "paperclipTtsChunk"
    const val EVENT_ERROR = "paperclipTtsError"
  }
}
