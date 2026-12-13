package com.hesham.focusflow;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;

/**
 * Serves the sound files the user picked to whoever asks, read-only.
 *
 * A notification channel's sound has to be a URI that the system can open when it
 * plays the notification, and the system is a different process from the app, so a
 * file:// path in the app's private folder is not readable there. This provider is
 * the read side of that: it exposes only the sounds folder, only for reading, and
 * nothing else in the app.
 */
public class SoundFileProvider extends ContentProvider {

    @Override
    public boolean onCreate() {
        return true;
    }

    private File resolve(Uri uri) {
        String name = uri == null ? null : uri.getLastPathSegment();
        if (name == null || name.isEmpty()) return null;
        if (name.contains("/") || name.contains("..")) return null;
        return new File(SoundChannelPlugin.dir(getContext()), name);
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws java.io.FileNotFoundException {
        File f = resolve(uri);
        if (f == null || !f.exists()) throw new java.io.FileNotFoundException(String.valueOf(uri));
        if (mode != null && mode.contains("w")) throw new java.io.FileNotFoundException("read only");
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) {
        String name = uri == null ? "" : String.valueOf(uri.getLastPathSegment()).toLowerCase();
        if (name.endsWith(".mp3")) return "audio/mpeg";
        if (name.endsWith(".m4a")) return "audio/mp4";
        if (name.endsWith(".wav")) return "audio/x-wav";
        if (name.endsWith(".ogg") || name.endsWith(".oga")) return "audio/ogg";
        if (name.endsWith(".opus")) return "audio/opus";
        if (name.endsWith(".aac")) return "audio/aac";
        if (name.endsWith(".flac")) return "audio/flac";
        return "audio/*";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        return null;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
