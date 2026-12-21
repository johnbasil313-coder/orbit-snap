# Reusable Android Emulator QA Guide (Windows / Android SDK)

This guide documents the reusable official Android Emulator test environment configured for **Orbit Snap** and future Android/Capacitor apps.

> **Strict Safety Rule**: Always target the emulator explicitly via `-s <emulator-serial>` (e.g. `-s emulator-5554`). Never run un-targeted `adb` commands when a physical phone might be connected.

---

## 1. Environment Configuration

| Component | Value |
|---|---|
| Android SDK (`ANDROID_HOME`) | `%LOCALAPPDATA%\Android\Sdk` |
| JDK 21 (`JAVA_HOME`) | `%LOCALAPPDATA%\Programs\Eclipse Adoptium\jdk-21` |
| Emulator Binary | `%LOCALAPPDATA%\Android\Sdk\emulator\emulator.exe` (`37.3.10.0`) |
| Hardware Acceleration | Windows Hypervisor Platform (`WHPX`) — verified `accel: 0` |
| System Image | `system-images;android-35;google_apis_playstore;x86_64` (Android 15 + Play Store) |
| Reusable AVD Name | `Pixel_Play_API35` (`pixel_7`, `2048 MB` RAM, `4096M` data partition, `PlayStore.enabled=yes`) |

---

## 2. One-Time Health Checks

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:JAVA_HOME    = "$env:LOCALAPPDATA\Programs\Eclipse Adoptium\jdk-21"

# 1. Verify hardware acceleration (must report WHPX usable, code 0)
& "$env:ANDROID_HOME\emulator\emulator.exe" -accel-check

# 2. Verify available AVD
& "$env:ANDROID_HOME\emulator\emulator.exe" -list-avds
```

---

## 3. Boot Emulator & Verify ADB + Play Store (No Sign-In Required)

```powershell
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
$adb = "$sdk\platform-tools\adb.exe"

# Launch headless with modest 2048 MB RAM (remove -no-window to view live UI)
Start-Process -FilePath "$sdk\emulator\emulator.exe" -ArgumentList @(
  "-avd", "Pixel_Play_API35",
  "-no-window", "-no-audio", "-no-boot-anim",
  "-gpu", "auto", "-memory", "2048", "-no-snapshot-save"
)

# Wait for emulator serial ONLY (never touches physical USB devices)
do {
  Start-Sleep -Seconds 2
  $emu = (& $adb devices | Select-String -Pattern '^(emulator-\d+)\s+device' |
    ForEach-Object { $_.Matches[0].Groups[1].Value } | Select-Object -First 1)
} until ($emu)

# Wait until Android finishes full boot
do {
  Start-Sleep -Seconds 2
  $booted = (& $adb -s $emu shell getprop sys.boot_completed).Trim()
} until ($booted -eq "1")

# Verify API level & Google Play Store presence (without signing in)
& $adb -s $emu shell getprop ro.build.version.sdk
& $adb -s $emu shell pm path com.android.vending
```

---

## 4. Clean Install Smoke Test

```powershell
$pkg = "com.orbitsnap.game"
$apk = "d:\Games\orbit-snap\android\app\build\outputs\apk\debug\app-debug.apk"

# Ensure clean slate
& $adb -s $emu uninstall $pkg 2>$null
& $adb -s $emu logcat -c

# Install & verify package version
& $adb -s $emu install "$apk"
& $adb -s $emu shell dumpsys package $pkg | Select-String -Pattern "versionCode=|versionName="

# Launch MainActivity & verify running process + zero fatal exceptions
& $adb -s $emu shell am start -W -n "$pkg/.MainActivity"
Start-Sleep -Seconds 4
& $adb -s $emu shell pidof $pkg
& $adb -s $emu logcat -d -s AndroidRuntime:E chromium:E Capacitor:E

# Capture screenshot evidence
& $adb -s $emu exec-out screencap -p > "emulator-clean-install.png"
```

---

## 5. In-Place Upgrade Smoke Test (Retaining Prior App Data)

```powershell
$pkg  = "com.orbitsnap.game"
$vOld = "d:\Games\orbit-snap\release\alpha-1.1\app-debug-alpha-1.1.apk"
$vNew = "d:\Games\orbit-snap\android\app\build\outputs\apk\debug\app-debug.apk"

# 1. Clean install prior version (v1.1 / versionCode 2)
& $adb -s $emu uninstall $pkg 2>$null
& $adb -s $emu install "$vOld"
& $adb -s $emu shell am start -W -n "$pkg/.MainActivity"
Start-Sleep -Seconds 4

# 2. Verify v1.1 runs and creates app data (play or inspect WebView Local Storage via run-as)
& $adb -s $emu shell run-as $pkg ls -la app_webview/Default/Local Storage/leveldb

# 3. Install new version IN-PLACE (-r) without uninstalling
& $adb -s $emu install -r "$vNew"
& $adb -s $emu shell dumpsys package $pkg | Select-String -Pattern "versionCode=|versionName="

# 4. Launch upgraded app & confirm prior saved data survived intact
& $adb -s $emu shell am start -W -n "$pkg/.MainActivity"
Start-Sleep -Seconds 4
& $adb -s $emu shell pidof $pkg
& $adb -s $emu exec-out screencap -p > "emulator-upgrade-1.2.png"
```

---

## 6. Clean Shutdown (Free Host RAM)

```powershell
& $adb -s $emu emu kill
```
