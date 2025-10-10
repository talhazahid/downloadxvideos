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
