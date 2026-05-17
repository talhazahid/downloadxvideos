package com.savevideoz.app.data.api

import com.savevideoz.app.data.model.*
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.*

interface VideoApiService {

    @GET("api/health")
    suspend fun checkHealth(): Response<ResponseBody>

    @POST("api/video/info")
    suspend fun getVideoInfo(@Body request: VideoInfoRequest): Response<VideoInfoResponse>

    @POST("api/video/download")
    suspend fun downloadVideo(@Body request: DownloadRequest): Response<DownloadResponse>

    @GET("api/video/progress/{downloadId}")
    suspend fun getDownloadProgress(@Path("downloadId") downloadId: String): Response<DownloadProgress>

    @Streaming
    @GET("api/download/{downloadId}/{filename}")
    suspend fun downloadFile(
        @Path("downloadId") downloadId: String,
        @Path("filename", encoded = true) filename: String
    ): Response<ResponseBody>

    @Streaming
    @GET
    suspend fun downloadFileByUrl(@Url url: String): Response<ResponseBody>

    @HEAD
    suspend fun headByUrl(@Url url: String): Response<Void>

    @Streaming
    @GET
    suspend fun downloadFileByUrlRange(
        @Url url: String,
        @Header("Range") range: String
    ): Response<ResponseBody>

    @GET("api/download-limit/status")
    suspend fun getDownloadLimitStatus(): Response<Map<String, Any>>

    @GET
    suspend fun getByUrl(@Url url: String): Response<ResponseBody>
}
