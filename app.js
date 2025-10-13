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
                downloadsRemaining: null, // Downloads left this hour
                maxDownloadsPerHour: 10, // Maximum downloads per hour
                supportedPlatforms: [
                    // 'youtube.com', 'youtu.be', // YouTube disabled
                    'instagram.com',
                    'facebook.com', 'fb.watch',
                    'tiktok.com',
                    'linkedin.com',
                    // 'reddit.com', // Reddit disabled - requires authentication
                    'twitter.com', 'x.com'
                ]
            };
        },
        mounted() {
            // Cancel downloads on page refresh/close
            window.addEventListener('beforeunload', this.cancelDownload);
            // Initialize download count
            this.updateDownloadCount();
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
                    // if (hostname.includes('reddit.com')) return 'Reddit'; // Reddit disabled

                    return hostname.replace('www.', '');
                } catch {
                    return '';
                }
            }
        },
        methods: {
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
                    const text = await navigator.clipboard.readText();
                    this.videoUrl = text.trim();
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
                        this.error = `Sorry, ${platformName} is not supported at this time. Supported platforms: Facebook, Instagram, TikTok, Twitter, LinkedIn`;
                    } else {
                        this.error = 'Please enter a valid video URL from supported platforms (Facebook, Instagram, TikTok, Twitter, LinkedIn)';
                    }
                    return;
                }

                this.loading = true;
                this.error = '';
                this.videoData = null;

                try {
                    // Try client-side extraction first (YouTube & Reddit work best)
                    if (window.ClientExtractors && ClientExtractors.supportsClientSide(this.videoUrl)) {
                        console.log('Attempting client-side extraction (browser-based, no IP blocks)...');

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
                    });

                    this.videoData = response.data;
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

            startProgressSimulation() {
                // Reset and start progress simulation
                this.downloadProgress = 0;

                // Simulate progress with realistic conversion feel
                this.progressInterval = setInterval(() => {
                    if (this.downloadProgress < 90) {
                        // Progress slows down as it approaches 90%
                        const increment = Math.random() * (10 - this.downloadProgress / 10);
                        this.downloadProgress = Math.min(90, this.downloadProgress + increment);
                    }
                }, 200);
            },

            stopProgressSimulation(complete = true) {
                if (this.progressInterval) {
                    clearInterval(this.progressInterval);
                    this.progressInterval = null;
                }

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

            getDownloadData() {
                // Get download data from localStorage
                const data = localStorage.getItem('downloadData');
                if (data) {
                    return JSON.parse(data);
                }
                return { count: 0, resetTime: Date.now() + 3600000 }; // Reset in 1 hour
            },

            setDownloadData(data) {
                // Save download data to localStorage
                localStorage.setItem('downloadData', JSON.stringify(data));
            },

            updateDownloadCount() {
                const data = this.getDownloadData();
                const now = Date.now();

                // Check if hour has passed
                if (now >= data.resetTime) {
                    // Reset counter
                    data.count = 0;
                    data.resetTime = now + 3600000; // Next hour
                    this.setDownloadData(data);
                }

                this.downloadsRemaining = this.maxDownloadsPerHour - data.count;
            },

            incrementDownloadCount() {
                const data = this.getDownloadData();
                data.count = Math.min(data.count + 1, this.maxDownloadsPerHour);
                this.setDownloadData(data);
                this.updateDownloadCount();
            },

            async downloadVideo() {
                if (!this.selectedFormat) return;

                this.downloadLoading = true;
                this.startProgressSimulation();

                try {
                    // Try direct download if URL is available (faster - downloads from source CDN)
                    if (this.selectedFormat.has_direct_url && this.selectedFormat.direct_url) {
                        console.log('Attempting direct download from CDN...');

                        try {
                            // Use fetch with blob for direct download from source
                            const response = await fetch(this.selectedFormat.direct_url);

                            if (response.ok) {
                                const blob = await response.blob();
                                const url = window.URL.createObjectURL(blob);

                                // Generate filename from video title and quality
                                const ext = this.selectedFormat.format.toLowerCase();
                                const filename = `${this.videoData.title.replace(/[^a-z0-9]/gi, '_')}_${this.selectedFormat.quality}.${ext}`;

                                const link = document.createElement('a');
                                link.href = url;
                                link.download = filename;
                                document.body.appendChild(link);
                                link.click();
                                document.body.removeChild(link);

                                // Clean up blob URL
                                setTimeout(() => window.URL.revokeObjectURL(url), 100);

                                console.log('Direct download successful!');
                                this.stopProgressSimulation(true); // Complete progress
                                this.incrementDownloadCount(); // Track download
                                this.downloadLoading = false;
                                return;
                            } else {
                                console.warn('Direct download failed, falling back to server download...');
                            }
                        } catch (directErr) {
                            console.warn('Direct download error, falling back to server download:', directErr);
                        }
                    }

                    // Fallback to server-side download (for platforms without direct URLs or if direct fails)
                    console.log('Using server-side download...');
                    const response = await axios.post('/api/video/download', {
                        url: this.videoUrl,
                        format_id: this.selectedFormat.format_id,
                        quality: this.selectedFormat.quality
                    });

                    if (response.data.success) {
                        const link = document.createElement('a');
                        link.href = response.data.downloadUrl;
                        link.download = response.data.filename;
                        link.target = '_blank';
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        this.stopProgressSimulation(true); // Complete progress on success
                        this.incrementDownloadCount(); // Track download
                    }

                } catch (err) {
                    console.error('Error downloading video:', err);
                    this.error = err.response?.data?.error || 'Failed to download video. Please try again.';
                    this.stopProgressSimulation(false); // Stop without completing on error
                } finally {
                    this.downloadLoading = false;
                }
            }
        }
    });
};
