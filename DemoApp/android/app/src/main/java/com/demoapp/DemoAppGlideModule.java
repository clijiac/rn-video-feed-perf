package com.demoapp;

import android.content.Context;

import androidx.annotation.NonNull;

import com.bumptech.glide.GlideBuilder;
import com.bumptech.glide.annotation.GlideModule;
import com.bumptech.glide.load.DecodeFormat;
import com.bumptech.glide.load.engine.bitmap_recycle.LruBitmapPool;
import com.bumptech.glide.load.engine.cache.InternalCacheDiskCacheFactory;
import com.bumptech.glide.load.engine.cache.LruResourceCache;
import com.bumptech.glide.module.AppGlideModule;
import com.bumptech.glide.request.RequestOptions;

/**
 * ASSUMPTION: Replaces FastImage's default unrestricted `AppGlideModule` (`excludeAppGlideModule = true`)
 * so Android image decoding and caching stay strictly bounded for heavy short-video feeds on
 * lower-RAM devices: 24 MiB RAM cache, 24 MiB reusable bitmap pool, 100 MiB disk cache, and
 * `PREFER_RGB_565` (halving decoded opaque poster bitmap footprint vs. ARGB_8888).
 */
@GlideModule
public final class DemoAppGlideModule extends AppGlideModule {
    private static final long MEMORY_CACHE_BYTES = 24L * 1024L * 1024L;
    private static final long BITMAP_POOL_BYTES = 24L * 1024L * 1024L;
    private static final long DISK_CACHE_BYTES = 100L * 1024L * 1024L;

    @Override
    public void applyOptions(@NonNull Context context, @NonNull GlideBuilder builder) {
        builder.setMemoryCache(new LruResourceCache(MEMORY_CACHE_BYTES));
        builder.setBitmapPool(new LruBitmapPool(BITMAP_POOL_BYTES));
        builder.setDiskCache(new InternalCacheDiskCacheFactory(context, DISK_CACHE_BYTES));
        builder.setDefaultRequestOptions(
            new RequestOptions().format(DecodeFormat.PREFER_RGB_565)
        );
    }

    @Override
    public boolean isManifestParsingEnabled() {
        return false;
    }
}
