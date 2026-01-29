#!/usr/bin/env node

/**
 * WhatsApp Setup Script
 * Run this once to authenticate your WhatsApp account
 */

require('dotenv').config();
const whatsappService = require('./whatsapp-service');

async function setup() {
    console.log('═══════════════════════════════════════════════════');
    console.log('  WhatsApp Bot Setup - SaveVideosPK');
    console.log('═══════════════════════════════════════════════════\n');

    // Check if phone number is configured
    const phoneNumber = process.env.WHATSAPP_PHONE;
    if (!phoneNumber) {
        console.error('❌ Error: WHATSAPP_PHONE not configured in .env file');
        console.log('\nPlease add your phone number to .env:');
        console.log('  WHATSAPP_PHONE=+923001234567');
        console.log('  (Replace with your actual number with country code)\n');
        process.exit(1);
    }

    console.log(`📱 Phone number configured: ${phoneNumber}\n`);

    try {
        // Initialize WhatsApp (will show QR code)
        await whatsappService.initialize();

        console.log('\n✅ WhatsApp authentication successful!');
        console.log('✅ Session saved - you won\'t need to scan QR again');

        // Send test message
        console.log('\n📤 Sending test message...');
        await whatsappService.sendMessage(
            phoneNumber,
            '✅ *WhatsApp Bot Setup Complete!*\n\nYour SaveVideosPK monitoring system is now connected and ready to send alerts.'
        );

        console.log('✅ Test message sent!');
        console.log('\n═══════════════════════════════════════════════════');
        console.log('  Setup Complete!');
        console.log('═══════════════════════════════════════════════════');
        console.log('\nNext steps:');
        console.log('1. Set up daily cronjob to run platform-health-monitor.js');
        console.log('2. Test the monitor: node platform-health-monitor.js');
        console.log('3. You\'ll receive WhatsApp alerts when platforms fail\n');

        // Disconnect
        await whatsappService.disconnect();
        process.exit(0);

    } catch (error) {
        console.error('\n❌ Setup failed:', error.message);
        await whatsappService.disconnect();
        process.exit(1);
    }
}

// Handle Ctrl+C
process.on('SIGINT', async () => {
    console.log('\n\n⚠️  Setup interrupted');
    await whatsappService.disconnect();
    process.exit(0);
});

setup();
