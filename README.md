# ScribePad

A standalone sermon note-taking and split-screen Bible study app built from the core Bible API, scripture detection, highlighting, and editorial design tokens of **Playground (Scribera)** — living completely independently in its own project.

## Core Features

- **Sermon Note Library**: Search, pin, tag, and organize all sermon notes with linked scripture badges right on each card.
- **Split-Screen Bible + Note Studio**: Read any of the 66 Bible books in a resizable split screen beside your sermon note. Supports **KJV, NIV, ESV, NLT, NASB, AMP, WEB, ASV, GNT, NET, RSV, and YLT** via Bolls.life API with local caching (no API key required).
- **Click-to-Highlight Scripture Anchoring**: Tap one or more verses while reading, pick a highlight color, and click **Highlight & Note**. The passage, text snapshot, and **exact Bible translation** are recorded directly into your note.
- **Click-to-Recall Exact Version**: Reopen any note and click a linked scripture pill — the Bible pane jumps straight back to that exact verse in the exact version you originally read it in.
- **Auto-Detected Scripture References**: References typed inside freeform notes (like `John 3:16` or `Romans 8:28`) automatically turn into clickable pills.
- **Floating Quick-Note Icon**: Toggleable draggable floating bubble (in-app on web, and backed by native `FloatingBubbleService` on Android with `SYSTEM_ALERT_WINDOW`).
- **Android Home Screen Widgets**: Companion native `ScribePadWidgetProvider` + widget layout ready under `android/app/src/main/` to launch directly into `?action=quick`.
- **Reading Themes & Export**: Light, Sepia, and Dark themes, adjustable font size, and one-click JSON backup.

## Getting Started

```bash
npm install
npm run dev
```

## Build for Production / Android

```bash
npm run build
# To wrap with Capacitor Android:
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap sync android
```

### Android Manifest Additions for Widget & Floating Icon

Add these inside `android/app/src/main/AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />

<!-- Inside <application> -->
<receiver
    android:name=".ScribePadWidgetProvider"
    android:exported="true">
    <intent-filter>
        <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
    </intent-filter>
    <meta-data
        android:name="android.appwidget.provider"
        android:resource="@xml/scribepad_widget_info" />
</receiver>

<service
    android:name=".FloatingBubbleService"
    android:enabled="true"
    android:exported="false" />
```
