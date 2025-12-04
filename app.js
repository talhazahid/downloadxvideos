// Shared Vue app component for all pages
const createVideoDownloaderApp = (platformFilter = null) => {
    const { createApp } = Vue;

    return createApp({
        data() {
            return {
                videoUrl: '',
                loading: false,
                downloadLoading: false,
                downloadProgress: 0,
                error: '',
                videoData: null,
                selectedFormat: null,
                platformFilter: platformFilter,
                downloadAbortController: null, // Track ongoing download
                progressInterval: null, // Track progress simulation
                maxDownloadsPerHour: 20, // Server-enforced limit (by IP address)
                downloadsRemaining: null, // Track remaining downloads
                processingMessage: '', // Current processing message
                processingMessages: [
                    'Hold on tight, we\'re almost there...',
                    'Processing your video with care...',
                    'Adding the final touches...',
                    'Just a few more seconds...',
                    'Quality matters, please wait...',
                    'Almost ready for download...',
                    'Wrapping things up nicely...'
                ],
                messageIndex: 0,
                messageInterval: null,
                supportedPlatforms: [
                    'youtube.com', 'youtu.be',
                    'instagram.com',
                    'facebook.com', 'fb.watch',
                    'tiktok.com',
                    'linkedin.com',
                    // 'reddit.com', // Reddit disabled - requires authentication
                    'twitter.com', 'x.com',
                    'dailymotion.com', 'dai.ly',
                    'twitch.tv',
                    'bilibili.com', 'b23.tv'
                ]
            };
        },
        mounted() {
            // Cancel downloads on page refresh/close
            window.addEventListener('beforeunload', this.cancelDownload);
            // Load download count from localStorage
            this.loadDownloadCount();
        },
        beforeUnmount() {
            // Clean up event listener
            window.removeEventListener('beforeunload', this.cancelDownload);
            this.cancelDownload();
        },
        computed: {
            isValidUrl() {
                if (!this.videoUrl) return false;
                try {
                    const url = new URL(this.videoUrl);
                    if (this.platformFilter) {
                        // Handle Twitter/X special case - both twitter.com and x.com are valid
                        if (this.platformFilter === 'twitter.com') {
                            return url.hostname.includes('twitter.com') || url.hostname.includes('x.com');
                        }
                        // Handle YouTube special case - both youtube.com and youtu.be are valid
                        if (this.platformFilter === 'youtube.com') {
                            return url.hostname.includes('youtube.com') || url.hostname.includes('youtu.be');
                        }
                        // Handle Dailymotion special case - both dailymotion.com and dai.ly are valid
                        if (this.platformFilter === 'dailymotion.com') {
                            return url.hostname.includes('dailymotion.com') || url.hostname.includes('dai.ly');
                        }
                        return url.hostname.includes(this.platformFilter);
                    }
                    return this.supportedPlatforms.some(platform =>
                        url.hostname.includes(platform)
                    );
                } catch {
                    return false;
                }
            },

            getPlatformName() {
                // Get friendly platform name from URL
                if (!this.videoUrl) return '';
                try {
                    const url = new URL(this.videoUrl);
                    const hostname = url.hostname.toLowerCase();

                    if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) return 'YouTube';
                    if (hostname.includes('instagram.com')) return 'Instagram';
                    if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) return 'Facebook';
                    if (hostname.includes('tiktok.com')) return 'TikTok';
                    if (hostname.includes('twitter.com') || hostname.includes('x.com')) return 'Twitter/X';
                    if (hostname.includes('linkedin.com')) return 'LinkedIn';
                    if (hostname.includes('dailymotion.com') || hostname.includes('dai.ly')) return 'Dailymotion';
                    if (hostname.includes('twitch.tv')) return 'Twitch';
                    if (hostname.includes('bilibili.com') || hostname.includes('b23.tv')) return 'Bilibili';
                    // if (hostname.includes('reddit.com')) return 'Reddit'; // Reddit disabled

                    return hostname.replace('www.', '');
                } catch {
                    return '';
                }
            }
        },
        methods: {
            loadDownloadCount() {
                // Load download tracking from localStorage
                const stored = localStorage.getItem('downloadTracking');
                if (stored) {
                    const data = JSON.parse(stored);
                    const now = Date.now();
                    // Reset if window expired (1 hour)
                    if (now - data.windowStart > 3600000) {
                        this.downloadsRemaining = this.maxDownloadsPerHour;
                        this.saveDownloadCount();
                    } else {
                        this.downloadsRemaining = Math.max(0, this.maxDownloadsPerHour - data.count);
                    }
                } else {
                    this.downloadsRemaining = this.maxDownloadsPerHour;
                    this.saveDownloadCount();
                }
            },

            saveDownloadCount() {
                const stored = localStorage.getItem('downloadTracking');
                let data;
                if (stored) {
                    data = JSON.parse(stored);
                    const now = Date.now();
                    // Reset if window expired
                    if (now - data.windowStart > 3600000) {
                        data = { count: 0, windowStart: now };
                    }
                } else {
                    data = { count: 0, windowStart: Date.now() };
                }
                localStorage.setItem('downloadTracking', JSON.stringify(data));
            },

            incrementDownloadCount() {
                const stored = localStorage.getItem('downloadTracking');
                let data = stored ? JSON.parse(stored) : { count: 0, windowStart: Date.now() };
                const now = Date.now();

                // Reset if window expired
                if (now - data.windowStart > 3600000) {
                    data = { count: 1, windowStart: now };
                } else {
                    data.count += 1;
                }

                localStorage.setItem('downloadTracking', JSON.stringify(data));
                this.downloadsRemaining = Math.max(0, this.maxDownloadsPerHour - data.count);
            },

            cancelDownload() {
                // Abort any ongoing download
                if (this.downloadAbortController) {
                    console.log('Cancelling ongoing download...');
                    this.downloadAbortController.abort();
                    this.downloadAbortController = null;
                    this.downloadLoading = false;
                }
            },

            async pasteFromClipboard() {
                try {
                    let text = await navigator.clipboard.readText();
                    text = text.trim();

                    // Strip Bilibili title from share URLs (format: 【title】 URL)
                    if (text.includes('bilibili.com') || text.includes('b23.tv')) {
                        const urlMatch = text.match(/(https?:\/\/[^\s]+)/);
                        if (urlMatch) {
                            text = urlMatch[1];
                        }
                    }

                    this.videoUrl = text;
                    this.error = '';
                } catch (err) {
                    this.error = 'Failed to read clipboard. Please paste manually or allow clipboard access.';
                }
            },

            clearUrl() {
                this.videoUrl = '';
                this.videoData = null;
                this.error = '';
                this.selectedFormat = null;
            },

            async fetchVideo() {
                if (!this.isValidUrl) {
                    const platformName = this.getPlatformName;

                    if (this.platformFilter) {
                        this.error = `Please enter a valid ${this.platformFilter} URL`;
                    } else if (platformName && platformName !== '') {
                        // Detected a platform but not supported
                        this.error = `Sorry, ${platformName} is not supported at this time. Supported platforms: YouTube, Facebook, Instagram, TikTok, Twitter, LinkedIn`;
                    } else {
                        this.error = 'Please enter a valid video URL from supported platforms (YouTube, Facebook, Instagram, TikTok, Twitter, LinkedIn)';
                    }
                    return;
                }

                this.loading = true;
                this.error = '';
                this.videoData = null;

                try {
                    // Try client-side extraction first (works better for Facebook/Instagram)
                    // Downloads will still go through server for watermarking
                    if (window.ClientExtractors && ClientExtractors.supportsClientSide(this.videoUrl)) {
                        console.log('Attempting client-side extraction (browser-based)...');
                        try {
                            this.videoData = await ClientExtractors.extract(this.videoUrl);
                            this.selectedFormat = this.videoData.formats[0];
                            console.log('Client-side extraction successful!');
                            return;
                        } catch (clientError) {
                            console.warn('Client-side extraction failed, falling back to server:', clientError);
                        }
                    }

                    // Fallback to server-side extraction
                    console.log('Using server-side extraction...');
                    const response = await axios.post('/api/video/info', {
                        url: this.videoUrl
                    }, {
                        timeout: 180000 // 3 minutes timeout for video info
                    });

                    this.videoData = response.data;

                    // Twitch: Check duration limit (5 minutes = 300 seconds)
                    if (this.platformFilter === 'twitch.tv' && this.videoData.duration) {
                        const durationSeconds = typeof this.videoData.duration === 'string'
                            ? this.parseDuration(this.videoData.duration)
                            : this.videoData.duration;

                        if (durationSeconds > 300) { // 5 minutes limit
                            // Mark video data to indicate download is disabled
                            this.videoData.downloadDisabled = true;
                            this.videoData.downloadDisabledReason = `This video is ${this.formatDuration(durationSeconds)} long. We only support Twitch clips under 5 minutes for download. Please try a different clip.`;
                        }
                    }

                    this.selectedFormat = this.videoData.formats[0];

                } catch (err) {
                    console.error('Error fetching video:', err);
                    this.error = err.response?.data?.error || 'Failed to fetch video. Please check the URL and try again.';
                } finally {
                    this.loading = false;
                }
            },

            formatViews(count) {
                if (!count) return 'Unknown';
                if (count >= 1000000) return Math.floor(count / 1000000) + 'M views';
                if (count >= 1000) return Math.floor(count / 1000) + 'K views';
                return count + ' views';
            },

            parseDuration(durationStr) {
                // Parse duration string like "5:30" or "1:23:45" to seconds
                if (typeof durationStr === 'number') return durationStr;
                if (!durationStr) return 0;

                const parts = durationStr.split(':').map(Number);
                let seconds = 0;

                if (parts.length === 3) {
                    seconds = parts[0] * 3600 + parts[1] * 60 + parts[2]; // HH:MM:SS
                } else if (parts.length === 2) {
                    seconds = parts[0] * 60 + parts[1]; // MM:SS
                } else if (parts.length === 1) {
                    seconds = parts[0]; // SS
                }

                return seconds;
            },

            formatDuration(seconds) {
                // Format seconds to MM:SS or HH:MM:SS
                if (typeof seconds === 'string') seconds = this.parseDuration(seconds);

                const hours = Math.floor(seconds / 3600);
                const minutes = Math.floor((seconds % 3600) / 60);
                const secs = Math.floor(seconds % 60);

                if (hours > 0) {
                    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
                } else {
                    return `${minutes}:${String(secs).padStart(2, '0')}`;
                }
            },

            startProgressSimulation() {
                // Reset and start progress simulation
                this.downloadProgress = 0;
                this.messageIndex = 0;
                this.processingMessage = '';

                // Simulate progress with realistic conversion feel
                this.progressInterval = setInterval(() => {
                    if (this.downloadProgress < 90) {
                        // Progress slows down as it approaches 90%
                        const increment = Math.random() * (10 - this.downloadProgress / 10);
                        this.downloadProgress = Math.min(90, this.downloadProgress + increment);
                    } else {
                        // At 90%, keep it at 90 and show rotating messages
                        this.downloadProgress = 90;

                        // Start rotating messages if not already started
                        if (!this.messageInterval) {
                            this.processingMessage = this.processingMessages[0];
                            this.messageInterval = setInterval(() => {
                                this.messageIndex = (this.messageIndex + 1) % this.processingMessages.length;
                                this.processingMessage = this.processingMessages[this.messageIndex];
                            }, 3000); // Rotate every 3 seconds
                        }
                    }
                }, 200);
            },

            stopProgressSimulation(complete = true) {
                if (this.progressInterval) {
                    clearInterval(this.progressInterval);
                    this.progressInterval = null;
                }

                if (this.messageInterval) {
                    clearInterval(this.messageInterval);
                    this.messageInterval = null;
                }

                this.processingMessage = '';

                if (complete) {
                    // Complete the progress bar
                    this.downloadProgress = 100;
                    // Reset after a short delay
                    setTimeout(() => {
                        this.downloadProgress = 0;
                    }, 500);
                } else {
                    this.downloadProgress = 0;
                }
            },

            async downloadVideo() {
                if (!this.selectedFormat) return;

                this.downloadLoading = true;
                this.startProgressSimulation();

                try {
                    // Server-side download (no watermark for speed)
                    console.log('Using server-side download...');
                    const payload = {
                        url: this.videoUrl,
                        format_id: this.selectedFormat.format_id,
                        quality: this.selectedFormat.quality
                    };

                    // If format has a direct URL (Instagram HTML scraping, etc.), send it to server
                    // This allows efficient direct downloads without needing yt-dlp
                    if (this.selectedFormat.direct_url) {
                        payload.direct_url = this.selectedFormat.direct_url;
                        console.log('Using direct download URL for faster processing...');
                    } else if (this.videoData && this.videoData.formats && this.videoData.formats[0]?.direct_url) {
                        // Fallback: try to get direct_url from videoData formats if selectedFormat doesn't have it
                        payload.direct_url = this.videoData.formats[0].direct_url;
                        console.log('Using direct download URL from video data...');
                    }

                    const response = await axios.post('/api/video/download', payload, {
                        timeout: 900000 // 15 minutes timeout - increased for large files
                    });

                    if (response.data.success) {
                        // Force progress to 95% before attempting download
                        this.downloadProgress = 95;

                        const link = document.createElement('a');
                        link.href = response.data.downloadUrl;
                        link.download = response.data.filename;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);

                        // Wait a moment then complete progress
                        setTimeout(() => {
                            this.stopProgressSimulation(true); // Complete progress on success
                            this.incrementDownloadCount(); // Track successful download
                        }, 500);
                    }

                } catch (err) {
                    console.error('Error downloading video:', err);
                    // Handle rate limit errors (429) specifically
                    if (err.response?.status === 429) {
                        this.error = 'Download limit reached (20 per hour per IP address). Please try again after 1 hour. Note: The limit is enforced by your IP address and cannot be bypassed by changing browsers or clearing data.';
                    } else {
                        this.error = err.response?.data?.error || 'Failed to download video. Please try again.';
                    }
                    this.stopProgressSimulation(false); // Stop without completing on error
                } finally {
                    this.downloadLoading = false;
                }
            }
        }
    });
};
