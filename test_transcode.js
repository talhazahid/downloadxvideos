const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

async function testVP9Transcode() {
    const testFile = 'downloads/test_vp9_video.mp4';
    const downloadId = 'test-' + Date.now();
    const h264File = path.join('downloads', `${downloadId}_h264.mp4`);
    
    try {
        // Check codec
        const { stdout: probeOutput } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 '${testFile}'`);
        const videoCodec = probeOutput.trim().toLowerCase();
        
        console.log('Original codec:', videoCodec);
        
        if (videoCodec === 'vp9') {
            console.log('Transcoding VP9 to H.264...');
            // Transcode VP9 to H.264
            await execAsync(`ffmpeg -i '${testFile}' -c:v libx264 -crf 31 -preset veryfast -maxrate 2200k -bufsize 4400k -c:a aac -b:a 112k -y '${h264File}'`);
            
            // Check new codec
            const { stdout: newProbeOutput } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 '${h264File}'`);
            const newCodec = newProbeOutput.trim().toLowerCase();
            
            console.log('New codec:', newCodec);
            console.log('Transcode successful:', newCodec === 'h264');
            
            // Clean up
            fs.unlinkSync(h264File);
        }
    } catch (error) {
        console.error('Error:', error.message);
    }
}

const execAsync = require('util').promisify(exec);
testVP9Transcode();