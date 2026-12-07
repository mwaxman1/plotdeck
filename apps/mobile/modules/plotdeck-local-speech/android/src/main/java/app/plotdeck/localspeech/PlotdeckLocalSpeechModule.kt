package app.plotdeck.localspeech

import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

/** Returns only an installed, embedded English voice; never sends text to a TTS engine here. */
class PlotdeckLocalSpeechModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PlotdeckLocalSpeech")

    AsyncFunction("offlineVoice") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      var engine: TextToSpeech? = null
      engine = TextToSpeech(context) { status ->
        Handler(Looper.getMainLooper()).post {
          val tts = engine
          try {
            val voice = if (status == TextToSpeech.SUCCESS) tts?.voices?.firstOrNull {
              it.locale == Locale.US &&
                !it.isNetworkConnectionRequired &&
                TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features
            } else null
            promise.resolve(voice?.name)
          } catch (_: Exception) {
            promise.resolve(null)
          } finally {
            tts?.shutdown()
          }
        }
      }
    }
  }
}
