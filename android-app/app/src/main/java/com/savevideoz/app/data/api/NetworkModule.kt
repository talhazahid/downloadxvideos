package com.savevideoz.app.data.api

import com.savevideoz.app.BuildConfig
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {

    private const val WEB_USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    @Provides
    @Singleton
    fun provideOkHttpClient(): OkHttpClient {
        val debugBodyLogger = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BODY else HttpLoggingInterceptor.Level.NONE
        }
        val debugBasicLogger = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE
        }

        return OkHttpClient.Builder()
            .addInterceptor { chain ->
                val request = chain.request()
                val requestUrl = request.url
                val host = requestUrl.host.lowercase()
                val path = requestUrl.encodedPath
                val isBilibiliHost = host.endsWith("bilibili.com") ||
                    host.endsWith("bilivideo.com") ||
                    host.endsWith("hdslb.com") ||
                    host.endsWith("akamaized.net")
                val isTwitterHost = host.endsWith("twitter.com") || host.endsWith("x.com") || host.endsWith("twimg.com")
                val acceptHeader = if (isTwitterHost || isBilibiliHost) "*/*" else "application/json"

                val builder = request.newBuilder()
                    .header("User-Agent", WEB_USER_AGENT)
                    .header("Accept", acceptHeader)

                if (isTwitterHost) {
                    builder.header("Accept-Language", "en-US,en;q=0.9")
                    builder.header("Referer", "https://twitter.com/")
                } else if (isBilibiliHost) {
                    builder.header("Referer", "https://www.bilibili.com/")
                }

                // Disable transparent gzip for likely binary downloads to preserve Content-Length header.
                if (acceptHeader == "*/*" && !path.endsWith(".json", ignoreCase = true)) {
                    builder.header("Accept-Encoding", "identity")
                }

                chain.proceed(builder.build())
            }
            .addInterceptor { chain ->
                val request = chain.request()
                val path = request.url.encodedPath
                val acceptHeader = request.header("Accept").orEmpty()
                val isLikelyStreamingDownload =
                    request.method.equals("GET", ignoreCase = true) && acceptHeader == "*/*"

                // Important: HttpLoggingInterceptor.Level.BODY buffers the entire response body in memory
                // before returning, which breaks streaming download progress. Keep full logging for JSON
                // APIs, but avoid BODY logging for likely binary/streaming downloads.
                if (isLikelyStreamingDownload) debugBasicLogger.intercept(chain) else debugBodyLogger.intercept(chain)
            }
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.MINUTES)
            .writeTimeout(20, TimeUnit.MINUTES)
            .build()
    }

    @Provides
    @Singleton
    fun provideRetrofit(okHttpClient: OkHttpClient): Retrofit {
        return Retrofit.Builder()
            .baseUrl("https://twitter.com/")
            .client(okHttpClient)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
    }

    @Provides
    @Singleton
    fun provideVideoApiService(retrofit: Retrofit): VideoApiService {
        return retrofit.create(VideoApiService::class.java)
    }
}
