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

            // Use YouTube's internal API (innertube) - multiple client fallbacks
            const clients = [
                { name: 'ANDROID', version: '17.31.35' },
                { name: 'IOS', version: '17.33.2' },
                { name: 'WEB', version: '2.20230622.06.00' },
                { name: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', version: '2.0' }
            ];

            for (const client of clients) {
                try {
                    const response = await fetch('https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Origin': 'https://www.youtube.com',
                            'Referer': 'https://www.youtube.com/'
                        },
                        body: JSON.stringify({
                            videoId: videoId,
                            context: {
                                client: {
                                    clientName: client.name,
                                    clientVersion: client.version,
                                    hl: 'en',
                                    gl: 'US'
                                }
                            }
                        })
                    });

                    if (!response.ok) {
                        console.warn(`YouTube ${client.name} client failed:`, response.status);
                        continue;
                    }

                    const data = await response.json();

                    if (data.playabilityStatus?.status === 'UNPLAYABLE') {
                        console.warn(`Video unplayable with ${client.name} client`);
                        continue;
                    }

                    const streamingData = data.streamingData;
                    if (!streamingData || (!streamingData.formats && !streamingData.adaptiveFormats)) {
                        console.warn(`No streaming data from ${client.name} client`);
                        continue;
                    }

                    console.log(`Successfully extracted with ${client.name} client`);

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
                                    direct_url: null, // Disable direct download - YouTube URLs need auth/CORS handling
                                    has_direct_url: false, // Force server-side download for proper handling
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
                                    direct_url: null, // Disable direct download
                                    has_direct_url: false, // Force server-side download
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
                    console.warn(`YouTube ${client.name} extraction failed:`, clientError);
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

            // Extract shortcode from URL
            const shortcode = url.match(/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/)?.[1];
            if (!shortcode) throw new Error('Invalid Instagram URL');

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
        // YouTube and Reddit work best with client-side
        return hostname.includes('youtube.com') ||
               hostname.includes('youtu.be') ||
               hostname.includes('reddit.com');
    }
};

// Export for use in app.js
if (typeof window !== 'undefined') {
    window.ClientExtractors = ClientExtractors;
}
