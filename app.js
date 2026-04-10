// ==========================================
// 1. VIEW NAVIGATION LOGIC
// ==========================================
const views = {
    home: document.getElementById('home-view'),
    borrow: document.getElementById('borrow-view'),
    return: document.getElementById('return-view'),
    account: document.getElementById('account-view'),
    register: document.getElementById('register-view'),
    status: document.getElementById('status-view') // The centered status screen
};

// Function to switch between screens
function showView(viewName) {
    Object.values(views).forEach(view => {
        view.classList.add('hidden');
    });
    views[viewName].classList.remove('hidden');
}

// Attach click events to the Home Screen buttons
document.getElementById('btn-nav-borrow').addEventListener('click', () => showView('borrow'));
document.getElementById('btn-nav-return').addEventListener('click', () => showView('return'));
document.getElementById('btn-nav-account').addEventListener('click', () => showView('account'));
document.getElementById('btn-nav-register').addEventListener('click', () => showView('register'));

// Attach click events to all "Back to Home" buttons
document.querySelectorAll('.btn-home').forEach(btn => {
    btn.addEventListener('click', () => {
        showView('home');
        clearAllInputs(); 
    });
});

// Logout Button Logic
document.getElementById('btn-logout-account').addEventListener('click', () => {
    // Hide details and show login
    document.getElementById('account-details').classList.add('hidden');
    document.getElementById('account-login-form').classList.remove('hidden');
    
    // Hide both standard and admin panels to reset state
    document.getElementById('standard-user-panel').classList.add('hidden');
    document.getElementById('admin-panel').classList.add('hidden');

    // Stop the background timer
    if (typeof accountTimerInterval !== 'undefined') clearInterval(accountTimerInterval);
    
    // Go back to home and clear inputs
    showView('home');
    clearAllInputs();
});

// ==========================================
// 2. HELPER FUNCTIONS
// ==========================================

// Displays standard error/success messages
function showMessage(elementId, message, isError = false) {
    const el = document.getElementById(elementId);
    el.textContent = message;
    el.className = isError ? 'text-error' : 'text-success';
}

// Controls the centered Status Screen
function showStatusScreen(title, message, showHomeButton = false) {
    showView('status');
    
    document.getElementById('status-title').textContent = title;
    
    const msgElement = document.getElementById('status-message');
    msgElement.textContent = message;
    
    // Change text color based on success or error
    if (title.includes("Error") || title.includes("Cancelled")) {
        msgElement.className = "text-error";
    } else {
        msgElement.className = "text-success";
    }

    const homeBtn = document.getElementById('btn-status-home');
    if (showHomeButton) {
        homeBtn.classList.remove('hidden');
    } else {
        homeBtn.classList.add('hidden');
    }
}

// Clears all inputs and hidden data to protect the next user
function clearAllInputs() {
    // Because the RFIDs are now standard <input> tags, this clears them automatically
    document.querySelectorAll('input').forEach(input => input.value = '');
    
    const borrowInput = document.getElementById('borrow-user-name');
    const returnInput = document.getElementById('return-user-name');
    
    // Crucial: Clear the hidden RFID tags 
    borrowInput.removeAttribute('data-uid');
    returnInput.removeAttribute('data-uid');
    
    document.getElementById('borrow-status-msg').textContent = '';
    document.getElementById('return-status-msg').textContent = '';
    document.getElementById('reg-error-msg').textContent = '';

    // Make sure the account screens reset if they click Back to Home
    document.getElementById('account-login-form').classList.remove('hidden');
    document.getElementById('account-details').classList.add('hidden');
    document.getElementById('standard-user-panel').classList.add('hidden');
    document.getElementById('admin-panel').classList.add('hidden');
}

// ==========================================
// 3. HARDWARE EVENT HANDLERS (Called by mqtt.js)
// ==========================================

// This runs when the ESP32 scans an RFID card
async function handleRFIDRead(uid) {
    console.log("Web App processed RFID: " + uid);
    
    if (!views.register.classList.contains('hidden')) {
        // Place the tag in the textbox
        document.getElementById('reg-rfid-display').value = uid;
        
        // Instantly tell the user it worked!
        showMessage('reg-error-msg', 'ID Scanned successfully!', false);
    } 
    else {
        const isBorrow = !views.borrow.classList.contains('hidden');
        const nameInput = document.getElementById(isBorrow ? 'borrow-user-name' : 'return-user-name');
        const msgBox = isBorrow ? 'borrow-status-msg' : 'return-status-msg';
        
        nameInput.value = "Loading...";
        
        // Ask Firebase for the Full Name (Function is in firebase.js)
        const fullName = await fetchNameByRFID(uid);
        
        if (fullName) {
            nameInput.value = fullName; 
            nameInput.dataset.uid = uid;      
            showMessage(msgBox, 'ID found! Please enter password.', false);
        } else {
            nameInput.value = "Unregistered Tag";
            nameInput.removeAttribute('data-uid');
            showMessage(msgBox, 'This ID is not registered.', true);
        }
    }
}

// This runs when the ESP32 triggers the limit switch
function handleHardwareAction(actionPayload) {
    // .trim() removes invisible spaces or newlines sent by the ESP32
    const cleanAction = actionPayload.trim(); 
    
    if (cleanAction === "ACTION_COMPLETE") {
        console.log("Hardware locked successfully!");
        if (typeof finalizeHardwareTransaction === "function") {
            finalizeHardwareTransaction("ACTION_COMPLETE");
        }
    } else if (cleanAction === "TIMEOUT") {
        console.log("Hardware timed out.");
        if (typeof finalizeHardwareTransaction === "function") {
            finalizeHardwareTransaction("TIMEOUT");
        }
    }
}