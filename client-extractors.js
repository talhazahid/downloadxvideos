// Client-Side Video Extractors
// This mimics how browser extensions work - extracting video URLs directly from platform APIs
// No server involvement = No IP blocking

const ClientExtractors = {
    // YouTube Extractor - Uses YouTube's innertube API (same as youtube.com uses)
    async extractYouTube(url) {
        try {
            const videoId = url.match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1];
            if (!videoId) throw new Error('Invalid YouTube URL');

            console.log('Extracting YouTube video via client-side API:', videoId);

            // Use YouTube's internal API (innertube) - multiple client fallbacks with enhanced headers
            const clients = [
                {
                    name: 'ANDROID',
                    version: '19.09.37',
                    clientName: 3,
                    osName: 'Android',
                    osVersion: '14',
                    androidSdkVersion: 34,
                    userAgent: 'com.google.android.youtube/19.09.37 (Linux; U; Android 14) gzip'
                },
                {
                    name: 'IOS',
                    version: '19.09.3',
                    clientName: 5,
                    deviceMake: 'Apple',
                    deviceModel: 'iPhone16,2',
                    osName: 'iOS',
                    osVersion: '17.5.1.21F90',
                    userAgent: 'com.google.ios.youtube/19.09.3 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)'
                },
                {
                    name: 'WEB',
                    version: '2.20240304.00.00',
                    clientName: 1,
                    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
                },
                {
                    name: 'MWEB',
                    version: '2.20240304.08.00',
                    clientName: 2,
                    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.6261.105 Mobile Safari/537.36'
                }
            ];

            for (const client of clients) {
                try {
                    const context = {
                        client: {
                            hl: 'en',
                            gl: 'US',
                            clientName: client.clientName,
                            clientVersion: client.version,
                        }
                    };

                    // Add platform-specific context
                    if (client.osName) context.client.osName = client.osName;
                    if (client.osVersion) context.client.osVersion = client.osVersion;
                    if (client.androidSdkVersion) context.client.androidSdkVersion = client.androidSdkVersion;
                    if (client.deviceMake) context.client.deviceMake = client.deviceMake;
                    if (client.deviceModel) context.client.deviceModel = client.deviceModel;

                    const payload = {
                        videoId: videoId,
                        context: context,
                        contentCheckOk: true,
                        racyCheckOk: true
                    };

                    const headers = {
                        'Content-Type': 'application/json',
                        'User-Agent': client.userAgent
                    };

                    // Only add web-specific headers for web clients
                    if (client.name === 'WEB' || client.name === 'MWEB') {
                        headers['X-YouTube-Client-Name'] = client.clientName.toString();
                        headers['X-YouTube-Client-Version'] = client.version;
                        headers['Origin'] = 'https://www.youtube.com';
                        headers['Referer'] = 'https://www.youtube.com/';
                    }

                    console.log(`Trying YouTube ${client.name} client...`);

                    // Use CORS proxy to bypass browser restrictions
                    const response = await fetch('/api/youtube/proxy', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ videoId, client })
                    });

                    if (!response.ok) {
                        console.warn(`YouTube ${client.name} client failed with status:`, response.status);
                        continue;
                    }

                    const data = await response.json();

                    // Check playability
                    if (data.playabilityStatus?.status === 'UNPLAYABLE' ||
                        data.playabilityStatus?.status === 'ERROR' ||
                        data.playabilityStatus?.status === 'LOGIN_REQUIRED') {
                        console.warn(`Video unplayable with ${client.name} client:`, data.playabilityStatus?.reason);
                        continue;
                    }

                    const streamingData = data.streamingData;
                    if (!streamingData || (!streamingData.formats && !streamingData.adaptiveFormats)) {
                        console.warn(`No streaming data from ${client.name} client`);
                        continue;
                    }

                    console.log(`✅ Successfully extracted with ${client.name} client`);

                    // Parse formats
                    const formats = [];

                    // Combined formats (video + audio in one)
                    if (streamingData.formats) {
                        streamingData.formats.forEach(format => {
                            if (format.url) {
                                formats.push({
                                    quality: format.qualityLabel || `${format.height}p` || 'Unknown',
                                    format: 'MP4',
                                    format_id: `yt_${format.itag}`,
                                    height: format.height,
                                    fps: format.fps || 30,
                                    direct_url: format.url, // Enable direct download
                                    has_direct_url: true, // Try direct download first
                                    filesize: format.contentLength
                                });
                            }
                        });
                    }

                    // Adaptive formats (video only or audio only)
                    if (streamingData.adaptiveFormats) {
                        streamingData.adaptiveFormats.forEach(format => {
                            if (format.url && format.mimeType.includes('video')) {
                                formats.push({
                                    quality: format.qualityLabel || `${format.height}p` || 'Unknown',
                                    format: format.mimeType.includes('mp4') ? 'MP4' : 'WEBM',
                                    format_id: `yt_adaptive_${format.itag}`,
                                    height: format.height,
                                    fps: format.fps || 30,
                                    direct_url: format.url,
                                    has_direct_url: true,
                                    filesize: format.contentLength
                                });
                            }
                        });
                    }

                    const videoDetails = data.videoDetails || {};
                    const thumbnails = videoDetails.thumbnail?.thumbnails || [];
                    const bestThumbnail = thumbnails[thumbnails.length - 1]?.url || '';

                    return {
                        title: videoDetails.title || 'YouTube Video',
                        duration: this.formatDuration(parseInt(videoDetails.lengthSeconds) || 0),
                        thumbnail: bestThumbnail,
                        uploader: videoDetails.author || 'Unknown',
                        view_count: parseInt(videoDetails.viewCount) || 0,
                        formats: formats.slice(0, 15),
                        platform: 'YouTube',
                        id: videoId,
                        extracted_at: new Date().toISOString(),
                        extraction_method: 'client_side'
                    };

                } catch (clientError) {
                    console.warn(`YouTube ${client.name} extraction failed:`, clientError.message);
                    continue;
                }
            }

            throw new Error('All YouTube client methods failed');

        } catch (error) {
            console.error('YouTube client-side extraction failed:', error);
            throw error;
        }
    },

    // Reddit Extractor - Uses Reddit's JSON API
    async extractReddit(url) {
        try {
            const postId = url.match(/comments\/([a-z0-9]+)/i)?.[1];
            if (!postId) throw new Error('Invalid Reddit URL');

            console.log('Extracting Reddit video via client-side:', postId);

            // Try multiple Reddit endpoints
            const endpoints = [
                url.replace('www.reddit.com', 'old.reddit.com') + '.json',
                url + '.json',
                `https://api.reddit.com/api/info.json?id=t3_${postId}`
            ];

            for (const endpoint of endpoints) {
                try {
                    const response = await fetch(endpoint, {
                        headers: {
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                            'Accept': 'application/json'
                        }
                    });

                    if (!response.ok) continue;

                    const data = await response.json();
                    const post = data?.[0]?.data?.children?.[0]?.data || data?.data?.children?.[0]?.data;

                    if (!post) continue;

                    const videoData = post.secure_media?.reddit_video || post.media?.reddit_video;

                    if (videoData && videoData.fallback_url) {
                        console.log('Reddit video found!');

                        return {
                            title: post.title || 'Reddit Video',
                            duration: this.formatDuration(videoData.duration),
                            thumbnail: post.thumbnail?.startsWith('http') ? post.thumbnail : null,
                            uploader: post.author || 'Unknown',
                            view_count: post.ups || 0,
                            formats: [{
                                quality: `${videoData.height}p`,
                                format: 'MP4',
                                format_id: 'reddit_video',
                                height: videoData.height,
                                fps: 30,
                                direct_url: null, // Disable - Reddit video/audio are separate, need server merge
                                has_direct_url: false, // Force server-side to merge video+audio
                                has_audio: videoData.has_audio || false,
                                video_url: videoData.fallback_url // Keep for server-side processing
                            }],
                            platform: 'Reddit',
                            id: postId,
                            extracted_at: new Date().toISOString(),
                            extraction_method: 'client_side'
                        };
                    }

                } catch (endpointError) {
                    console.warn('Reddit endpoint failed:', endpointError);
                    continue;
                }
            }

            throw new Error('Could not extract Reddit video');

        } catch (error) {
            console.error('Reddit client-side extraction failed:', error);
            throw error;
        }
    },

    // Instagram Extractor - Uses Instagram's GraphQL API
    async extractInstagram(url) {
        try {
            console.log('Extracting Instagram video via client-side:', url);

            // Extract shortcode from URL (supports posts, reels, tv, and stories)
            let shortcode = url.match(/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/)?.[1];

            // Check if it's a story URL (e.g., /stories/username/story_id)
            if (!shortcode) {
                const storyMatch = url.match(/stories\/[^\/]+\/(\d+)/);
                if (storyMatch) {
                    // Instagram Stories require authentication - throw error for client-side
                    throw new Error('Instagram Stories require authentication. Our service currently only supports public posts, Reels, and IGTV videos.');
                }
            }

            if (!shortcode) throw new Error('Invalid Instagram URL - unable to extract shortcode or story ID');

            // Method 1: Try Instagram's public GraphQL endpoint
            try {
                const graphqlUrl = `https://www.instagram.com/graphql/query/?query_hash=2b0673e0dc4580674a88d426fe00ea90&variables=${encodeURIComponent(JSON.stringify({
                    shortcode: shortcode
                }))}`;

                const response = await fetch(graphqlUrl, {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15',
                        'Accept': '*/*',
                        'X-Requested-With': 'XMLHttpRequest'
                    }
                });

                if (response.ok) {
                    const data = await response.json();
                    const media = data.data?.shortcode_media;

                    if (media && media.video_url) {
                        return {
                            title: media.edge_media_to_caption?.edges?.[0]?.node?.text?.substring(0, 100) || 'Instagram Video',
                            duration: this.formatDuration(media.video_duration || 0),
                            thumbnail: media.display_url,
                            uploader: media.owner?.username || 'Unknown',
                            view_count: media.video_view_count || 0,
                            formats: [{
                                quality: `${media.dimensions?.height}p` || 'HD',
                                format: 'MP4',
                                format_id: 'instagram_video',
                                height: media.dimensions?.height,
                                direct_url: media.video_url,
                                has_direct_url: false // Instagram URLs expire quickly, use server fallback
                            }],
                            platform: 'Instagram',
                            id: shortcode,
                            extracted_at: new Date().toISOString(),
                            extraction_method: 'client_side'
                        };
                    }
                }
            } catch (graphqlError) {
                console.warn('Instagram GraphQL failed:', graphqlError);
            }

            // If client-side fails, fallback to server
            throw new Error('Instagram requires server-side extraction');

        } catch (error) {
            console.error('Instagram client-side extraction failed:', error);
            throw error;
        }
    },

    // TikTok Extractor - Uses TikTok's OEmbed API
    async extractTikTok(url) {
        try {
            console.log('Extracting TikTok video via client-side:', url);

            // Try TikTok's OEmbed endpoint first
            const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;

            const response = await fetch(oembedUrl);
            if (response.ok) {
                const data = await response.json();

                // OEmbed gives us thumbnail and title, but not video URL
                // We need to parse the HTML or use server-side for actual download
                console.log('TikTok OEmbed data retrieved, but video URL needs server extraction');
            }

            // TikTok has strong protections, recommend server-side
            throw new Error('TikTok requires server-side extraction');

        } catch (error) {
            console.error('TikTok client-side extraction failed:', error);
            throw error;
        }
    },

    // Twitter/X Extractor - Uses Twitter's API
    async extractTwitter(url) {
        try {
            console.log('Extracting Twitter/X video via client-side:', url);

            // Twitter's API requires authentication
            // For client-side, we need to use syndication API or guest token

            const tweetId = url.match(/status\/(\d+)/)?.[1];
            if (!tweetId) throw new Error('Invalid Twitter URL');

            // Try Twitter syndication API (no auth required)
            const syndicationUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=`;

            try {
                const response = await fetch(syndicationUrl);
                if (response.ok) {
                    const data = await response.json();
                    console.log('Twitter syndication data:', data);

                    // Parse video URLs from syndication response
                    // This API has limited data, may need server fallback
                }
            } catch (syndicationError) {
                console.warn('Twitter syndication failed:', syndicationError);
            }

            throw new Error('Twitter requires server-side extraction');

        } catch (error) {
            console.error('Twitter client-side extraction failed:', error);
            throw error;
        }
    },

    // Helper function to format duration
    formatDuration(seconds) {
        if (!seconds) return 'Unknown';
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);

        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    },

    // Main extraction dispatcher
    async extract(url) {
        const hostname = new URL(url).hostname.toLowerCase();

        if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) {
            return await this.extractYouTube(url);
        } else if (hostname.includes('reddit.com')) {
            return await this.extractReddit(url);
        } else if (hostname.includes('instagram.com')) {
            return await this.extractInstagram(url);
        } else if (hostname.includes('tiktok.com')) {
            return await this.extractTikTok(url);
        } else if (hostname.includes('twitter.com') || hostname.includes('x.com')) {
            return await this.extractTwitter(url);
        } else {
            throw new Error('Platform not supported for client-side extraction');
        }
    },

    // Check if platform supports client-side extraction
    supportsClientSide(url) {
        const hostname = new URL(url).hostname.toLowerCase();
        // Try client-side for ALL platforms first (fastest - direct CDN download)
        return hostname.includes('youtube.com') ||
               hostname.includes('youtu.be') ||
               hostname.includes('reddit.com') ||
               hostname.includes('instagram.com') ||
               hostname.includes('facebook.com') ||
               hostname.includes('fb.watch') ||
               hostname.includes('tiktok.com') ||
               hostname.includes('twitter.com') ||
               hostname.includes('x.com') ||
               hostname.includes('linkedin.com');
    }
};

// Export for use in app.js
if (typeof window !== 'undefined') {
    window.ClientExtractors = ClientExtractors;
}
