package expo.modules.studioexport

import android.app.Activity
import android.content.Intent
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.Scope
import expo.modules.kotlin.Promise

/** Google Play Services-এর AuthorizationClient। প্রথমবার Google-এর অনুমতি-পর্দা আসে; পরে চুপচাপ নতুন access token দেয়। */
object YtAuth {
  private const val REQ = 4711
  private var pending: Promise? = null

  fun authorize(activity: Activity, scopes: List<String>, promise: Promise) {
    try {
      val req = AuthorizationRequest.builder().setRequestedScopes(scopes.map { Scope(it) }).build()
      Identity.getAuthorizationClient(activity).authorize(req)
        .addOnSuccessListener { r ->
          if (r.hasResolution()) {
            val pi = r.pendingIntent
            if (pi == null) { promise.reject("E_AUTH", "অনুমতি-পর্দা খোলা যায়নি।", null); return@addOnSuccessListener }
            pending?.reject("E_AUTH", "আগের অনুরোধ বাতিল।", null)
            pending = promise
            try { activity.startIntentSenderForResult(pi.intentSender, REQ, null, 0, 0, 0) }
            catch (e: Exception) { pending = null; promise.reject("E_AUTH", "অনুমতি-পর্দা খোলা যায়নি: ${e.message}", e) }
          } else {
            val t = r.accessToken
            if (t.isNullOrEmpty()) promise.reject("E_AUTH", "Google টোকেন দেয়নি। আবার চেষ্টা করুন।", null) else promise.resolve(t)
          }
        }
        .addOnFailureListener { e -> promise.reject("E_AUTH", explain(e), e) }
    } catch (e: Exception) { promise.reject("E_AUTH", explain(e), e) }
  }

  fun onResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQ) return
    val p = pending ?: return; pending = null
    if (resultCode != Activity.RESULT_OK) { p.reject("E_CANCEL", "আপনি অনুমতি দেননি।", null); return }
    try {
      val t = Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(data).accessToken
      if (t.isNullOrEmpty()) p.reject("E_AUTH", "Google টোকেন দেয়নি।", null) else p.resolve(t)
    } catch (e: ApiException) { p.reject("E_AUTH", explain(e), e) } catch (e: Exception) { p.reject("E_AUTH", explain(e), e) }
  }

  private fun explain(e: Exception): String {
    val code = (e as? ApiException)?.statusCode
    return when (code) {
      10 -> "Google Cloud-এ Android ক্লায়েন্টের প্যাকেজ নাম বা SHA-1 মেলেনি (ডেভেলপার-ত্রুটি, কোড 10)।"
      12500, 12501 -> "লগইন বাতিল বা ব্যর্থ হয়েছে।"
      7 -> "ইন্টারনেট সংযোগ নেই।"
      17, 16 -> "Google Play Services পাওয়া যায়নি বা পুরোনো। Play Store থেকে আপডেট করুন।"
      else -> "Google অনুমোদন ব্যর্থ" + (if (code != null) " (কোড $code)" else "") + (e.message?.let { ": $it" } ?: "")
    }
  }
}
