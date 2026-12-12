package expo.modules.studioexport

import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.provider.AlarmClock
import android.provider.Settings
import android.view.KeyEvent

/** JARVIS ফোন-নিয়ন্ত্রণ: শুধু Android-এর অফিসিয়াল ইনটেন্ট/সেবা। কোনো নিরাপত্তা-বাধা এড়ানো হয় না।
 *  অ্যালার্ম/টাইমার: ঘড়ি-অ্যাপের নিজের পর্দা খোলে (ব্যবহারকারী নিজে দেখে নিশ্চিত করে)। */
object PhoneControl {
  private fun launch(ctx: Context, i: Intent) { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); ctx.startActivity(i) }

  fun flashlight(ctx: Context, on: Boolean) {
    val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
      ?: throw Exception("এই ফোনে টর্চ (ফ্ল্যাশলাইট) পাওয়া যায়নি।")
    try { cm.setTorchMode(id, on) } catch (e: Exception) { throw Exception("টর্চ চালানো যায়নি — ক্যামেরা হয়তো অন্য অ্যাপ ব্যবহার করছে।") }
  }

  /** নাম (ছোট হাতের, ল্যাটিন বা বাংলা) মিলিয়ে ইনস্টল-করা অ্যাপ খোলে। ফেরত: অ্যাপের আসল নাম। */
  fun openApp(ctx: Context, name: String): String {
    val pm = ctx.packageManager
    val q = name.trim().lowercase()
    if (q.length < 2) throw Exception("কোন অ্যাপ খুলব? নাম বলুন।")
    val main = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    val apps = pm.queryIntentActivities(main, 0).map { Triple(it.loadLabel(pm).toString(), it.activityInfo.packageName, it) }
    val exact = apps.firstOrNull { it.first.lowercase() == q }
    val part = exact ?: apps.filter { it.first.lowercase().contains(q) || q.contains(it.first.lowercase()) }.minByOrNull { it.first.length }
    val hit = part ?: apps.firstOrNull { it.second.lowercase().contains(q.replace(" ", "")) }
      ?: throw Exception("\"$name\" নামে কোনো অ্যাপ পাওয়া যায়নি।")
    val li = pm.getLaunchIntentForPackage(hit.second) ?: throw Exception("${hit.first} খোলা যায়নি।")
    launch(ctx, li); return hit.first
  }

  fun setAlarm(ctx: Context, hour: Int, minute: Int, label: String) {
    val i = Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, hour).putExtra(AlarmClock.EXTRA_MINUTES, minute)
      .putExtra(AlarmClock.EXTRA_MESSAGE, label).putExtra(AlarmClock.EXTRA_SKIP_UI, false)
    if (i.resolveActivity(ctx.packageManager) == null) throw Exception("এই ফোনে অ্যালার্ম-অ্যাপ পাওয়া যায়নি।")
    launch(ctx, i)
  }

  fun setTimer(ctx: Context, seconds: Int, label: String) {
    val i = Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, seconds).putExtra(AlarmClock.EXTRA_MESSAGE, label).putExtra(AlarmClock.EXTRA_SKIP_UI, false)
    if (i.resolveActivity(ctx.packageManager) == null) throw Exception("এই ফোনে টাইমার-অ্যাপ পাওয়া যায়নি।")
    launch(ctx, i)
  }

  fun openSettings(ctx: Context, kind: String) {
    val a = when (kind) {
      "wifi" -> Settings.ACTION_WIFI_SETTINGS; "bluetooth" -> Settings.ACTION_BLUETOOTH_SETTINGS; "sound" -> Settings.ACTION_SOUND_SETTINGS
      "display" -> Settings.ACTION_DISPLAY_SETTINGS; "battery" -> Intent.ACTION_POWER_USAGE_SUMMARY; "apps" -> Settings.ACTION_APPLICATION_SETTINGS
      "location" -> Settings.ACTION_LOCATION_SOURCE_SETTINGS; "airplane" -> Settings.ACTION_AIRPLANE_MODE_SETTINGS; "storage" -> Settings.ACTION_INTERNAL_STORAGE_SETTINGS
      else -> Settings.ACTION_SETTINGS
    }
    launch(ctx, Intent(a))
  }

  /** মিউজিক-অ্যাপে মিডিয়া-বোতাম পাঠানো (চালাও/থামাও/পরের/আগের)। চালু প্লেয়ার না থাকলে কিছু হয় না। */
  fun media(ctx: Context, op: String) {
    val code = when (op) { "play" -> KeyEvent.KEYCODE_MEDIA_PLAY; "pause" -> KeyEvent.KEYCODE_MEDIA_PAUSE; "toggle" -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
      "next" -> KeyEvent.KEYCODE_MEDIA_NEXT; "prev" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS; else -> throw Exception("অজানা মিডিয়া-কমান্ড") }
    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code)); am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
  }
}
