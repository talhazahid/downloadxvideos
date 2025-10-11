// Shared Vue app component for all pages
const createVideoDownloaderApp = (platformFilter = null) => {
    const { createApp } = Vue;

    return createApp({
        data() {
            return {
                videoUrl: '',
                loading: false,
                downloadLoading: false,
                error: '',
                videoData: null,
                selectedFormat: null,
                platformFilter: platformFilter,
                supportedPlatforms: [
                    'youtube.com', 'youtu.be',
                    'instagram.com',
                    'facebook.com', 'fb.watch',
                    'tiktok.com',
                    'linkedin.com',
                    'reddit.com',
                    'twitter.com', 'x.com'
                ]
            };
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
            }
        },
        methods: {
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
                    this.error = this.platformFilter
                        ? `Please enter a valid ${this.platformFilter} URL`
                        : 'Please enter a valid URL from supported platforms';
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

            async downloadVideo() {
                if (!this.selectedFormat) return;

                this.downloadLoading = true;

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
                    }

                } catch (err) {
                    console.error('Error downloading video:', err);
                    this.error = err.response?.data?.error || 'Failed to download video. Please try again.';
                } finally {
                    this.downloadLoading = false;
                }
            }
        }
    });
};
