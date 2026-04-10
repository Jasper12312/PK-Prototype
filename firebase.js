// ==========================================
// 1. FIREBASE INITIALIZATION
// ==========================================
// TODO: Replace this entire object with your actual Firebase Project config
const firebaseConfig = {
    apiKey: "AIzaSyCapy4kd8poJsR83xB9qwjARx31v7pwSA8",
    authDomain: "pk-prototype-3fa5c.firebaseapp.com",
    databaseURL: "https://pk-prototype-3fa5c-default-rtdb.firebaseio.com", // Ensure this is included!
    projectId: "pk-prototype-3fa5c",
    storageBucket: "pk-prototype-3fa5c.firebasestorage.app",
    messagingSenderId: "537547373356",
    appId: "1:537547373356:web:d5532f82ba55660cf28a89"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

// State variables to track what the hardware is currently doing
let pendingAction = null; 
let activeUserSchoolID = null;

// ==========================================
// 2. REGISTRATION LOGIC
// ==========================================
document.getElementById('btn-submit-register').addEventListener('click', async () => {
    const fName = document.getElementById('reg-firstname').value.trim();
    const lName = document.getElementById('reg-lastname').value.trim();
    const schoolID = document.getElementById('reg-school-id').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const pass = document.getElementById('reg-password').value;
    const confirmPass = document.getElementById('reg-confirm-password').value;
    
    // Grab the raw RFID tag from the new textbox
    const rfid = document.getElementById('reg-rfid-display').value.trim();

    // Basic Validation
    if (!fName || !lName || !schoolID || !email || !pass) {
        return showMessage('reg-error-msg', 'All fields are required.', true);
    }
    if (pass !== confirmPass) {
        return showMessage('reg-error-msg', 'Passwords do not match.', true);
    }
    if (!rfid) {
        return showMessage('reg-error-msg', 'Please scan your RFID card first.', true);
    }

    try {
        // Check if School ID already exists 
        const userSnapshot = await db.ref('users/' + schoolID).once('value');
        if (userSnapshot.exists()) {
            return showMessage('reg-error-msg', 'School ID is already registered.', true);
        }

        // Check if RFID already exists
        const rfidSnapshot = await db.ref('users').orderByChild('rfidUID').equalTo(rfid).once('value');
        if (rfidSnapshot.exists()) {
            return showMessage('reg-error-msg', 'This RFID tag is already registered to another user.', true);
        }

        // Save User to Firebase
        await db.ref('users/' + schoolID).set({
            firstName: fName,
            lastName: lName,
            schoolID: schoolID,
            rfidUID: rfid,
            email: email,
            password: pass, 
            isBanned: false,
            hasUmbrella: false,
            currentBorrowedTime: null
        });

        showMessage('reg-error-msg', 'Registration Successful! You can now login.', false);
        
        // Auto-redirect to home after 2 seconds
        setTimeout(() => document.querySelector('#register-view .btn-home').click(), 2000);

    } catch (error) {
        showMessage('reg-error-msg', 'Database Error: ' + error.message, true);
    }
});

// ==========================================
// 3. BORROW & RETURN AUTHENTICATION
// ==========================================
async function authenticateHardwareRequest(action) {
    const isBorrow = action === 'borrow';
    const msgBox = isBorrow ? 'borrow-status-msg' : 'return-status-msg';
    const nameInput = document.getElementById(isBorrow ? 'borrow-user-name' : 'return-user-name');
    const pass = document.getElementById(isBorrow ? 'borrow-password' : 'return-password').value;

    // Read the raw tag from the hidden attribute we set in app.js
    const rfid = nameInput.dataset.uid; 

    // Quick frontend checks
    if (!rfid) return showMessage(msgBox, 'Please scan your ID first.', true);
    if (!pass) return showMessage(msgBox, 'Please enter your password.', true);

    showMessage(msgBox, 'Verifying account...', false);

    try {
        // Find the user by their RFID tag
        const snapshot = await db.ref('users').orderByChild('rfidUID').equalTo(rfid).once('value');
        
        if (!snapshot.exists()) {
            return showMessage(msgBox, 'RFID not recognized. Please register.', true);
        }

        // Extract the user data
        const userData = Object.values(snapshot.val())[0];
        
        // Security & Status Checks
        if (userData.password !== pass) {
            return showMessage(msgBox, 'Incorrect password.', true);
        }
        if (userData.isBanned) {
            return showMessage(msgBox, 'Account banned. Please contact Admin.', true);
        }
        if (isBorrow && userData.hasUmbrella) {
            return showMessage(msgBox, 'You already have an unreturned umbrella!', true);
        }
        if (!isBorrow && !userData.hasUmbrella) {
            return showMessage(msgBox, 'Our records show you don\'t have an umbrella to return.', true);
        }

        // --- AUTHENTICATION SUCCESSFUL ---
        pendingAction = action;
        activeUserSchoolID = userData.schoolID;
        
        const actionText = isBorrow ? 'Get your umbrella...' : 'Insert your umbrella...';
        
        // Show the fullscreen status screen
        showStatusScreen("Unlocked!", actionText, false); 
        
        // Tell mqtt.js to fire the unlock command to the ESP32
        sendMQTTCommand("umbrella_kiosk/command/solenoid", "UNLOCK");

    } catch (error) {
        showMessage(msgBox, 'Error connecting to database.', true);
        console.error(error);
    }
}

// Attach event listeners to the forms
document.getElementById('btn-submit-borrow').addEventListener('click', () => authenticateHardwareRequest('borrow'));
document.getElementById('btn-submit-return').addEventListener('click', () => authenticateHardwareRequest('return'));

// ==========================================
// 4. FINALIZE TRANSACTION (Triggered by hardware)
// ==========================================
async function finalizeHardwareTransaction(hardwareStatus) {
    if (!pendingAction || !activeUserSchoolID) return; 

    if (hardwareStatus === "TIMEOUT") {
        showStatusScreen("Cancelled", "Hardware timeout. You took too long.", true);
    } 
    else if (hardwareStatus === "ACTION_COMPLETE") {
        const timestamp = Date.now();
        const isBorrow = pendingAction === 'borrow';

        // 1. Update the User's Profile
        await db.ref(`users/${activeUserSchoolID}`).update({
            hasUmbrella: isBorrow,
            currentBorrowedTime: isBorrow ? timestamp : null
        });

        // 2. Create a log in the Transactions folder
        const txnId = `txn_${timestamp}`;
        await db.ref(`transactions/${txnId}`).set({
            schoolID: activeUserSchoolID,
            action: pendingAction,
            timestamp: timestamp,
            status: "success"
        });

        const successMsg = isBorrow ? 'Please return in 5 minutes.' : 'Have a great time.';
        showStatusScreen("Thank You!", successMsg, true);
    }

    // Reset the state variables
    pendingAction = null;
    activeUserSchoolID = null;
}

// ==========================================
// 5. VIEW ACCOUNT & ADMIN DASHBOARD
// ==========================================
let accountTimerInterval; 

document.getElementById('btn-login-account').addEventListener('click', async () => {
    const schoolID = document.getElementById('account-school-id').value.trim();
    const pass = document.getElementById('account-password').value;

    if (!schoolID || !pass) return alert('Please enter School ID and Password');

    const snapshot = await db.ref(`users/${schoolID}`).once('value');
    if (!snapshot.exists() || snapshot.val().password !== pass) {
        return alert('Invalid credentials');
    }

    const userData = snapshot.val();
    
    // UI Update: Hide login form, show details, add name
    document.getElementById('account-login-form').classList.add('hidden');
    document.getElementById('account-details').classList.remove('hidden');
    document.getElementById('account-welcome-msg').textContent = `Welcome, ${userData.firstName}!`;

    clearInterval(accountTimerInterval); 

    // --- CHECK IF ADMIN ---
    if (userData.isAdmin === true) {
        document.getElementById('standard-user-panel').classList.add('hidden');
        document.getElementById('admin-panel').classList.remove('hidden');
        loadAdminTransactions(); 
    } 
    // --- STANDARD USER ---
    else {
        document.getElementById('admin-panel').classList.add('hidden');
        document.getElementById('standard-user-panel').classList.remove('hidden');
        
        if (userData.hasUmbrella && userData.currentBorrowedTime) {
            startCountdownTimer(userData.currentBorrowedTime);
        } else {
            document.getElementById('account-timer').textContent = "No active borrow.";
            document.getElementById('account-timer').className = "text-success";
        }
    }
});

function startCountdownTimer(borrowedTimestamp) {
    const timerElement = document.getElementById('account-timer');
    const fiveMinutesInMs = 5 * 60 * 1000;

    accountTimerInterval = setInterval(() => {
        const now = Date.now();
        const timePassed = now - borrowedTimestamp;
        const timeLeft = fiveMinutesInMs - timePassed;

        if (timeLeft <= 0) {
            timerElement.textContent = "OVERDUE!";
            timerElement.className = "timer-overdue";
            clearInterval(accountTimerInterval);
        } else {
            const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((timeLeft % (1000 * 60)) / 1000);
            timerElement.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} remaining`;
            timerElement.className = "text-success";
        }
    }, 1000); 
}

// Fetches the last 20 transactions and builds the HTML table
async function loadAdminTransactions() {
    const tbody = document.getElementById('admin-table-body');
    tbody.innerHTML = '<tr><td colspan="3">Loading data...</td></tr>';
    
    try {
        const snapshot = await db.ref('transactions').orderByChild('timestamp').limitToLast(20).once('value');
        tbody.innerHTML = ''; 
        
        if (!snapshot.exists()) {
            tbody.innerHTML = '<tr><td colspan="3">No transactions found.</td></tr>';
            return;
        }

        const txns = [];
        snapshot.forEach(child => { txns.push(child.val()); });
        txns.reverse();

        txns.forEach(txn => {
            const dateObj = new Date(txn.timestamp);
            const timeString = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const dateString = dateObj.toLocaleDateString([], { month: 'short', day: 'numeric' });
            
            const actionClass = txn.action === 'borrow' ? 'text-error' : 'text-success';
            
            const row = `
                <tr>
                    <td style="font-weight: 600;">${txn.schoolID}</td>
                    <td class="${actionClass}" style="text-transform: capitalize; font-weight: 600;">${txn.action}</td>
                    <td style="font-size: 0.85rem; color: #7f8c8d;">${dateString}, ${timeString}</td>
                </tr>
            `;
            tbody.innerHTML += row;
        });
    } catch (error) {
        tbody.innerHTML = '<tr><td colspan="3" class="text-error">Error loading database.</td></tr>';
        console.error(error);
    }
}

// ==========================================
// 6. HELPER: FETCH NAME BY RFID (Called by app.js)
// ==========================================
async function fetchNameByRFID(rfid) {
    try {
        const snapshot = await db.ref('users').orderByChild('rfidUID').equalTo(rfid).once('value');
        if (snapshot.exists()) {
            const userData = Object.values(snapshot.val())[0];
            return `${userData.firstName} ${userData.lastName}`;
        } else {
            return null; 
        }
    } catch (error) {
        console.error("Error fetching name:", error);
        return null;
    }
}