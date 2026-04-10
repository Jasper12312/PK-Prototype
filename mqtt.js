// ==========================================
// MQTT CONFIGURATION
// ==========================================
// Replace these with your HiveMQ Cloud details
const mqttBroker = "3ec850cdc45c48a797465a02448e6aba.s1.eu.hivemq.cloud";
const mqttPort = 8884; // 8884 is standard for HiveMQ WebSockets
const mqttUser = "espBTN";
const mqttPass = "Espbtn01";

// Generate a random Client ID for the web browser
const clientId = "WebAppKiosk_" + Math.random().toString(16).substr(2, 8);

// Create the Paho MQTT Client instance
const mqttClient = new Paho.MQTT.Client(mqttBroker, mqttPort, clientId);

// Set callback handlers
mqttClient.onConnectionLost = onConnectionLost;
mqttClient.onMessageArrived = onMessageArrived;

// ==========================================
// CONNECTION LOGIC
// ==========================================
function connectMQTT() {
    console.log("Connecting to HiveMQ via WebSockets...");
    mqttClient.connect({
        userName: mqttUser,
        password: mqttPass,
        useSSL: true, // Required for HiveMQ Cloud
        onSuccess: onConnect,
        onFailure: onFailure
    });
}

function onConnect() {
    console.log("✅ Connected to HiveMQ!");
    // Subscribe to the event topics the ESP32 publishes to
    mqttClient.subscribe("umbrella_kiosk/event/rfid_read");
    mqttClient.subscribe("umbrella_kiosk/event/hardware_action");
}

function onFailure(response) {
    console.error("❌ MQTT Connection failed: " + response.errorMessage);
    setTimeout(connectMQTT, 5000); // Try again in 5 seconds
}

function onConnectionLost(response) {
    if (response.errorCode !== 0) {
        console.error("⚠️ MQTT Connection Lost: " + response.errorMessage);
        connectMQTT(); // Attempt to reconnect
    }
}

// ==========================================
// MESSAGE HANDLING (Receiving from ESP32)
// ==========================================
function onMessageArrived(message) {
    const topic = message.destinationName;
    const payload = message.payloadString;
    console.log(`📥 Received [${topic}]: ${payload}`);

    // Send the payload to the handlers we created in app.js
    if (topic === "umbrella_kiosk/event/rfid_read") {
        handleRFIDRead(payload); 
    } 
    else if (topic === "umbrella_kiosk/event/hardware_action") {
        handleHardwareAction(payload); 
    }
}

// ==========================================
// PUBLISHING LOGIC (Sending to ESP32)
// ==========================================
function sendMQTTCommand(topic, payload) {
    if (mqttClient.isConnected()) {
        const message = new Paho.MQTT.Message(payload);
        message.destinationName = topic;
        mqttClient.send(message);
        console.log(`📤 Sent: [${topic}] ${payload}`);
    } else {
        console.error("Cannot send command, MQTT is disconnected.");
    }
}

// ==========================================
// TRIGGER COMMANDS (Attached to UI Buttons)
// ==========================================

// When user clicks "Scan ID" in Borrow or Return screens
document.getElementById('btn-scan-borrow').addEventListener('click', () => {
    sendMQTTCommand("umbrella_kiosk/command/scan_rfid", "START");
    document.getElementById('borrow-status-msg').textContent = "Scanning... Please tap your card.";
});

document.getElementById('btn-scan-return').addEventListener('click', () => {
    sendMQTTCommand("umbrella_kiosk/command/scan_rfid", "START");
    document.getElementById('return-status-msg').textContent = "Scanning... Please tap your card.";
});

document.getElementById('btn-scan-register').addEventListener('click', () => {
    sendMQTTCommand("umbrella_kiosk/command/scan_rfid", "START");
    document.getElementById('reg-error-msg').textContent = "Scanning... Please tap your card.";
});

// Start the connection as soon as the file loads
connectMQTT();