package expo.modules.studioexport

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.kotlin.Promise
import org.json.JSONArray

/** ভয়েস শোনা: ফোনের নিজস্ব SpeechRecognizer। ভাষার অফলাইন প্যাক ফোনে থাকলে ইন্টারনেট ছাড়াই চলে (EXTRA_PREFER_OFFLINE), না থাকলে ফোনের স্পিচ-সেবা (Google) নিজে ইন্টারনেট ব্যবহার করতে পারে। */
object SpeechListen {
  private val main = Handler(Looper.getMainLooper())
  private var sr: SpeechRecognizer? = null

  private fun message(code: Int): String = when (code) {
    SpeechRecognizer.ERROR_NO_MATCH -> "কিছু বুঝতে পারিনি। আবার বলুন।"
    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "কোনো কথা শুনতে পাইনি।"
    SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "ইন্টারনেট নেই, আর এই ভাষার অফলাইন ভয়েস-প্যাক ফোনে নেই। ফোনের Google অ্যাপ থেকে বাংলা অফলাইন ভাষা ডাউনলোড করুন, অথবা লিখে নির্দেশ দিন।"
    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "মাইক্রোফোনের অনুমতি দেওয়া হয়নি।"
    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "ভয়েস-সেবা ব্যস্ত। একটু পরে আবার চেষ্টা করুন।"
    SpeechRecognizer.ERROR_AUDIO -> "মাইক্রোফোন থেকে শব্দ নেওয়া যায়নি।"
    12, 13 -> "এই ভাষা ফোনের ভয়েস-সেবায় সমর্থিত নয়।"
    else -> "ভয়েস শোনা ব্যর্থ হয়েছে (কোড $code)।"
  }

  private fun release() { try { sr?.destroy() } catch (_: Exception) {} ; sr = null }

  fun listen(ctx: Context, lang: String, promise: Promise) {
    main.post {
      try {
        release()
        if (!SpeechRecognizer.isRecognitionAvailable(ctx)) { promise.reject("E_NO_SR", "এই ফোনে ভয়েস-শোনার সেবা (Google) পাওয়া যায়নি। লিখে নির্দেশ দিন।", null); return@post }
        val r = SpeechRecognizer.createSpeechRecognizer(ctx); sr = r
        var done = false
        r.setRecognitionListener(object : RecognitionListener {
          override fun onResults(b: Bundle?) {
            if (done) return; done = true
            val arr = JSONArray(); b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.forEach { arr.put(it) }
            promise.resolve(arr.toString()); release()
          }
          override fun onError(error: Int) { if (done) return; done = true; promise.reject("E_SR_$error", message(error), null); release() }
          override fun onReadyForSpeech(p: Bundle?) {}
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(v: Float) {}
          override fun onBufferReceived(b: ByteArray?) {}
          override fun onEndOfSpeech() {}
          override fun onPartialResults(p: Bundle?) {}
          override fun onEvent(t: Int, p: Bundle?) {}
        })
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
          putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L)
          putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
          putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false) // অনলাইনে বাংলা চলে; অফলাইন-প্যাক থাকলে ফোন নিজেই ব্যবহার করে
          putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
        }
        r.startListening(i)
      } catch (e: Exception) { promise.reject("E_SR", e.message ?: "ভয়েস শোনা শুরু করা যায়নি", e) }
    }
  }

  fun stop() { main.post { try { sr?.stopListening() } catch (_: Exception) {} } }
}
