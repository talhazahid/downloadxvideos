/**
 * Helper script to update platform test URLs
 * Run this to add real working URLs for monitoring
 */

const fs = require('fs').promises;
const path = require('path');

// Add your real working video URLs here
const REAL_TEST_URLS = {
    tiktok: [
        'https://www.tiktok.com/@abubakr54762/video/7596687842131102998', // Already working!
        'https://vt.tiktok.com/ZSjqCmNwH/'
    ],
    instagram: [
        'https://www.instagram.com/reel/PASTE_REAL_REEL_ID/', // Replace with real Instagram reel
        'https://www.instagram.com/p/PASTE_REAL_POST_ID/'     // Replace with real Instagram post
    ],
    facebook: [
        'https://www.facebook.com/watch/?v=PASTE_REAL_VIDEO_ID' // Replace with real Facebook video
    ],
    twitter: [
        'https://twitter.com/username/status/PASTE_REAL_STATUS_ID' // Replace with real tweet with video
    ],
    linkedin: [
        'https://www.linkedin.com/posts/username_activity-PASTE_REAL_ID' // Replace with real LinkedIn video post
    ],
    dailymotion: [
        'https://www.dailymotion.com/video/PASTE_REAL_VIDEO_ID' // Replace with real Dailymotion video
    ],
    twitch: [
        'https://www.twitch.tv/videos/PASTE_REAL_VIDEO_ID' // Replace with real Twitch VOD
    ],
    bilibili: [
        'https://www.bilibili.com/video/PASTE_REAL_BV_ID' // Replace with real Bilibili video
    ]
};

async function updateTestUrls() {
    try {
        // Read current monitor file
        const monitorPath = path.join(__dirname, 'platform-monitor.js');
        let content = await fs.readFile(monitorPath, 'utf8');

        // Backup first
        await fs.writeFile(
            `${monitorPath}.backup.${Date.now()}`,
            content
        );

        // Update URLs for each platform
        for (const [platform, urls] of Object.entries(REAL_TEST_URLS)) {
            const urlsJson = JSON.stringify(urls, null, 12).replace(/\n/g, '\n            ');
            const regex = new RegExp(
                `(${platform}:\\s*{[\\s\\S]*?urls:\\s*\\[)[\\s\\S]*?(\\][\\s\\S]*?expectedFormats)`,
                'g'
            );

            content = content.replace(regex, `$1\n            ${urlsJson}\n        $2`);
        }

        // Write updated file
        await fs.writeFile(monitorPath, content);
        console.log('✓ Updated platform-monitor.js with new test URLs');
        console.log('\nNext steps:');
        console.log('1. Review the changes in platform-monitor.js');
        console.log('2. Deploy to VPS: scp platform-monitor.js ubuntu@YOUR_SERVER_IP:~/savevideospk/');
        console.log('3. Test: ssh ubuntu@YOUR_SERVER_IP "cd savevideospk && node monitor-with-deploy.js"');

    } catch (error) {
        console.error('Error:', error.message);
    }
}

// Show current URLs
async function showCurrentUrls() {
    console.log('Current Test URLs Configuration:\n');

    for (const [platform, config] of Object.entries(REAL_TEST_URLS)) {
        console.log(`\n${platform.toUpperCase()}:`);
        config.forEach((url, i) => {
            const status = url.includes('PASTE_REAL') ? '❌ PLACEHOLDER' : '✅ REAL URL';
            console.log(`  ${i + 1}. ${status}: ${url}`);
        });
    }

    console.log('\n\nTo update:');
    console.log('1. Edit this file (update-test-urls.js)');
    console.log('2. Replace PASTE_REAL_* placeholders with actual video URLs');
    console.log('3. Run: node update-test-urls.js --update');
}

// CLI
const action = process.argv[2];
if (action === '--update') {
    updateTestUrls();
} else {
    showCurrentUrls();
}
