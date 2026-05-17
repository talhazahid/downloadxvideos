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

            prepareVideoData(rawData) {
                if (!rawData || typeof rawData !== 'object') return rawData;

                const inferMediaKind = (url = '') => {
                    const value = String(url || '').toLowerCase();
                    if (/\.(jpg|jpeg|png|webp)(\?|$)/.test(value)) return 'image';
                    return 'video';
                };

                const inferMediaExt = (url = '', mediaKind = 'video') => {
                    const value = String(url || '').toLowerCase();
                    const match = value.match(/\.([a-z0-9]{3,5})(\?|$)/);
                    if (match && match[1]) {
                        const ext = match[1].toLowerCase();
                        if (['jpg', 'jpeg', 'png', 'webp', 'mp4', 'webm', 'mkv', 'mov'].includes(ext)) {
                            return ext === 'jpeg' ? 'jpg' : ext;
                        }
                    }
                    return mediaKind === 'image' ? 'jpg' : 'mp4';
                };

                const normalized = { ...rawData };

                if (Array.isArray(normalized.media_items)) {
                    normalized.media_items = normalized.media_items
                        .map((item, idx) => {
                            const directUrl = item.direct_url || item.url || '';
                            const mediaKind = item.media_kind || inferMediaKind(directUrl);
                            const mediaIndex = Number(item.media_index || item.index || idx + 1);
                            const mediaExt = (item.media_ext || inferMediaExt(directUrl, mediaKind)).toLowerCase();

                            return {
                                ...item,
                                direct_url: directUrl,
                                media_kind: mediaKind,
                                media_ext: mediaExt,
                                media_index: Number.isInteger(mediaIndex) ? mediaIndex : idx + 1,
                                format_id: item.format_id || `ig_${mediaKind}_${idx + 1}`,
                                format: item.format || (mediaKind === 'image' ? mediaExt.toUpperCase() : 'MP4'),
                                quality: item.quality || `Slide ${idx + 1} (${mediaKind === 'image' ? 'Image' : 'Video'})`
                            };
                        })
                        .filter(item => item.direct_url);
                }

                if (Array.isArray(normalized.formats)) {
                    normalized.formats = normalized.formats.map((option, idx) => {
                        const directUrl = option.direct_url || option.url || '';
                        const mediaKind = option.media_kind || inferMediaKind(directUrl);
                        const mediaExt = (option.media_ext || inferMediaExt(directUrl, mediaKind)).toLowerCase();
                        const mediaIndex = Number(option.media_index || option.index || idx + 1);

                        return {
                            ...option,
                            media_kind: mediaKind,
                            media_ext: mediaExt,
                            media_index: Number.isInteger(mediaIndex) ? mediaIndex : idx + 1
                        };
                    });
                }

                if ((!Array.isArray(normalized.formats) || normalized.formats.length === 0) &&
                    Array.isArray(normalized.media_items) &&
                    normalized.media_items.length > 0) {
                    normalized.formats = normalized.media_items.map(item => ({ ...item }));
                }

                if (!Array.isArray(normalized.formats)) {
                    normalized.formats = [];
                }

                return normalized;
            },

            isSelectedFormat(option) {
                if (!this.selectedFormat || !option) return false;
                const selectedUrl = this.selectedFormat.direct_url || this.selectedFormat.url || '';
                const optionUrl = option.direct_url || option.url || '';
                if (selectedUrl && optionUrl) {
                    return selectedUrl === optionUrl && this.selectedFormat.quality === option.quality;
                }
                return this.selectedFormat.quality === option.quality && this.selectedFormat.format_id === option.format_id;
            },

            selectFormat(option) {
                if (!option) return;
                this.selectedFormat = option;
                if (option.thumbnail && this.videoData) {
                    this.videoData.thumbnail = option.thumbnail;
                }
            },

            selectMediaItem(item) {
                if (!item || !this.videoData) return;

                const mediaIndex = Number(item.media_index || item.index || 0);
                const match = (this.videoData.formats || []).find(format => {
                    if (Number(format.media_index || format.index || 0) !== mediaIndex) return false;
                    if (format.media_kind && item.media_kind) {
                        return format.media_kind === item.media_kind;
                    }
                    return true;
                });

                this.selectFormat(match || item);
            },

            async fetchVideo() {
                if (!this.isValidUrl) {
                    const platformName = this.getPlatformName;

                    if (this.platformFilter) {
                        this.error = `Please enter a valid ${this.platformFilter} URL`;
                    } else if (platformName && platformName !== '') {
                        // Detected a platform but not supported
                        this.error = `Sorry, ${platformName} is not supported at this time. Supported platforms: YouTube, Facebook, Instagram, Twitter, LinkedIn, Twitch, Bilibili, Dailymotion`;
                    } else {
                        this.error = 'Please enter a valid video URL from supported platforms (YouTube, Facebook, Instagram, Twitter, LinkedIn, Twitch, Bilibili, Dailymotion)';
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
                            this.videoData = this.prepareVideoData(await ClientExtractors.extract(this.videoUrl));
                            this.selectedFormat = this.videoData.formats[0] || null;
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

                    this.videoData = this.prepareVideoData(response.data);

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

                    this.selectedFormat = this.videoData.formats[0] || null;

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
                // Start rotating helper messages while the server works.
                this.downloadProgress = 0;
                this.messageIndex = 0;
                this.processingMessage = this.processingMessages[0];

                if (this.progressInterval) {
                    clearInterval(this.progressInterval);
                    this.progressInterval = null;
                }

                if (!this.messageInterval) {
                    this.messageInterval = setInterval(() => {
                        this.messageIndex = (this.messageIndex + 1) % this.processingMessages.length;
                        this.processingMessage = this.processingMessages[this.messageIndex];
                    }, 3000); // Rotate every 3 seconds
                }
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

            async trackServerProgress(downloadId) {
                if (this.progressInterval) {
                    clearInterval(this.progressInterval);
                    this.progressInterval = null;
                }

                const startedAt = Date.now();

                const poll = async () => {
                    // Safety timeout (20 minutes) to avoid infinite polling on the client
                    if (Date.now() - startedAt > 20 * 60 * 1000) {
                        throw new Error('Download timed out. Please try again.');
                    }

                    const resp = await axios.get(`/api/video/progress/${downloadId}`, { timeout: 15000 });
                    const p = resp.data || {};
                    const progress01 = typeof p.progress === 'number' ? p.progress : 0;
                    const status = (p.status || '').toString().toLowerCase();

                    const percent = Math.max(0, Math.min(progress01 * 100, 100));
                    this.downloadProgress = Math.min(percent, status === 'completed' ? 100 : 99);

                    if (status === 'queued' || status === 'initializing' || status === 'connected') {
                        this.processingMessage = 'Preparing download...';
                    } else if (status === 'merging') {
                        this.processingMessage = 'Finalizing...';
                    } else if (status === 'downloading') {
                        this.processingMessage = 'Downloading...';
                    }

                    if (status === 'completed') return true;
                    if (status === 'error') {
                        throw new Error(p.error || 'Failed to download video. Please try again.');
                    }
                    return false;
                };

                // Immediate poll then interval
                const completedNow = await poll();
                if (completedNow) return;

                return new Promise((resolve, reject) => {
                    this.progressInterval = setInterval(async () => {
                        try {
                            const done = await poll();
                            if (done) {
                                clearInterval(this.progressInterval);
                                this.progressInterval = null;
                                resolve();
                            }
                        } catch (e) {
                            clearInterval(this.progressInterval);
                            this.progressInterval = null;
                            reject(e);
                        }
                    }, 1000);
                });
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
                        quality: this.selectedFormat.quality,
                        async: true
                    };

                    if (this.selectedFormat.media_kind) {
                        payload.media_kind = this.selectedFormat.media_kind;
                    }
                    if (this.selectedFormat.media_ext) {
                        payload.media_ext = this.selectedFormat.media_ext;
                    }
                    const selectedMediaIndex = Number(this.selectedFormat.media_index);
                    if (Number.isInteger(selectedMediaIndex) && selectedMediaIndex > 0) {
                        payload.media_index = selectedMediaIndex;
                    }
                    if (payload.media_kind === 'image') {
                        payload.async = false;
                    }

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
                        timeout: 60000 // quick response; file generation happens in the background
                    });

                    if (response.data.success) {
                        const downloadId = response.data.downloadId;
                        const filename = response.data.filename;

                        if (response.data.downloadUrl) {
                            // Backwards compatible: server replied with immediate URL
                            this.downloadProgress = 95;
                            const link = document.createElement('a');
                            link.href = response.data.downloadUrl;
                            link.download = filename;
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                        } else {
                            // Async: poll progress then download when ready
                            await this.trackServerProgress(downloadId);
                            this.downloadProgress = 95;
                            const link = document.createElement('a');
                            link.href = `/api/download/${downloadId}/${encodeURIComponent(filename)}`;
                            link.download = filename;
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                        }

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
