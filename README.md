# ChatLedger mobile app

ChatLedger is a native Flutter app for Android and iOS. It has its own mobile
interface and connects directly to the same Firebase Authentication and
Cloud Firestore project as the ChatLedger website; it does not display the
website in a WebView.

## Features

- Email/password and Google sign-in, plus password reset
- Live community feed, post search, and a Following feed
- Markdown-style formatted threads, emoji, editing, and deletion
- Post reactions, saved threads, replies, and reply reactions
- Profiles, following/followers, and member search
- Create, discover, join, and leave communities
- Dark and light appearance

Posts and profiles use the website's existing Firestore collections. The app
reads and writes `posts`, `users`, and `communities`, including posts under
`communities/{communityId}/posts`. Sign in with an existing account to see its
shared data.

## Run on Android

From this directory, connect an Android phone with USB debugging enabled or
start an emulator, then run:

```powershell
flutter pub get
flutter devices
flutter run
```

To create a debug APK:

```powershell
flutter build apk --debug
```

The APK is written to
`build/app/outputs/flutter-apk/app-debug.apk`.

## Run on iOS

iOS builds require macOS with Xcode installed. Open this project on the Mac,
select an iOS simulator or connected iPhone, and run:

```sh
flutter pub get
flutter run
```

The iOS Google sign-in URL scheme is configured in
`ios/Runner/Info.plist`. The bundle ID and Firebase iOS app registration must
continue to match the values in `lib/firebase_options.dart`.

## Firebase requirements

The app's Android and iOS Firebase options are in `lib/firebase_options.dart`.
Before testing sign-in or shared data, confirm in Firebase Console that:

- Google sign-in is enabled for the same Firebase project.
- Email/password sign-in is enabled if you want to use that method.
- Firestore is set up and the project's published rules allow the app's
  signed-in users to read and write the collections above.

The Firebase web app and mobile app must point at the same project for website
and mobile data to stay in sync. Never put service-account credentials in the
mobile app.
