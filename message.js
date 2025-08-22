// messages.js - Independent Message Notification System
// Load this file BEFORE any other scripts in your HTML

(function() {
    // Firebase configuration
    const firebaseConfig = {
        apiKey: "AIzaSyC9uL_BX14Z6rRpgG4MT9Tca1opJl8EviQ",
        authDomain: "dating-connect.firebaseapp.com",
        projectId: "dating-connect",
        storageBucket: "dating-connect.appspot.com",
        messagingSenderId: "1062172180210",
        appId: "1:1062172180210:web:0c9b3c1578a5dbae58da6b"
    };

    // Global variables for message system
    let currentUser = null;
    let db = null; // Declare db at a higher scope
    let unsubscribeNewMessages = null;
    let notificationTimer = null;
    let unreadMessages = new Map();
    let dismissedNotifications = new Set();

    // Load Firebase scripts dynamically
    function loadFirebaseDependencies() {
        return new Promise((resolve) => {
            // Check if Firebase is already loaded
            if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length > 0) {
                resolve();
                return;
            }

            // Load Firebase App
            const firebaseAppScript = document.createElement('script');
            firebaseAppScript.src = 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js';
            document.head.appendChild(firebaseAppScript);

            firebaseAppScript.onload = function() {
                // Load Firebase Auth
                const firebaseAuthScript = document.createElement('script');
                firebaseAuthScript.src = 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth-compat.js';
                document.head.appendChild(firebaseAuthScript);

                firebaseAuthScript.onload = function() {
                    // Load Firebase Firestore
                    const firebaseFirestoreScript = document.createElement('script');
                    firebaseFirestoreScript.src = 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore-compat.js';
                    document.head.appendChild(firebaseFirestoreScript);

                    firebaseFirestoreScript.onload = function() {
                        // Initialize Firebase
                        firebase.initializeApp(firebaseConfig);
                        db = firebase.firestore(); // Initialize db here
                        resolve();
                    };
                };
            };
        });
    }

    // Initialize the message notification system
    function initMessageSystem() {
        loadFirebaseDependencies().then(() => {
            const auth = firebase.auth();
            
            // Listen for auth state changes
            auth.onAuthStateChanged((user) => {
                if (user) {
                    currentUser = user;
                    console.log('Message system: User logged in', user.uid);
                    startMessageListener(user);
                    // Clear dismissed notifications when user logs in
                    dismissedNotifications.clear();
                } else {
                    console.log('Message system: User logged out');
                    currentUser = null;
                    stopMessageListener();
                    clearNotificationTimer();
                    // Clear all notifications
                    clearAllNotifications();
                }
            });
        });
    }

    // Start listening for new messages
    function startMessageListener(user) {
        if (!user || !db) return;
        
        console.log('Message system: Starting message listener');
        
        // Query for conversations where the current user is a participant
        const conversationsQuery = db.collection('conversations')
            .where('participants', 'array-contains', user.uid);
        
        unsubscribeNewMessages = conversationsQuery.onSnapshot(async (snapshot) => {
            snapshot.docChanges().forEach(async (change) => {
                if (change.type === 'modified' || change.type === 'added') {
                    const conversation = change.doc.data();
                    const lastMessage = conversation.lastMessage;
                    
                    // Check if this is a new message from another user
                    if (lastMessage && lastMessage.senderId !== user.uid) {
                        const partnerId = conversation.participants.find(id => id !== user.uid);
                        
                        // Check if user is on a different page (not the chat page with this user)
                        const urlParams = new URLSearchParams(window.location.search);
                        const currentChatId = urlParams.get('id');
                        const currentPage = window.location.pathname.split('/').pop().split('.')[0];
                        
                        if (currentPage !== 'chat' || currentChatId !== partnerId) {
                            // Store message with timestamp
                            unreadMessages.set(partnerId, {
                                timestamp: new Date(),
                                message: lastMessage
                            });
                            
                            // Get partner info for notification
                            try {
                                const partnerDoc = await db.collection('users').doc(partnerId).get();
                                
                                if (partnerDoc.exists) {
                                    const partnerData = partnerDoc.data();
                                    
                                    // Show notification if not already dismissed
                                    if (!dismissedNotifications.has(partnerId)) {
                                        showMessageNotification(partnerData, lastMessage, partnerId);
                                    }
                                }
                            } catch (error) {
                                console.error('Error getting partner info:', error);
                            }
                        }
                    }
                }
            });
        }, (error) => {
            console.error('Message listener error:', error);
        });
    }

    // Stop listening for new messages
    function stopMessageListener() {
        if (unsubscribeNewMessages) {
            unsubscribeNewMessages();
            unsubscribeNewMessages = null;
        }
    }

    // Show message notification
    function showMessageNotification(partnerData, message, partnerId) {
        // Create notification element if it doesn't exist
        let notification = document.querySelector(`.message-notification[data-partner-id="${partnerId}"]`);
        
        if (!notification) {
            notification = document.createElement('div');
            notification.className = 'message-notification';
            notification.dataset.partnerId = partnerId;
            
            // Determine message preview text
            let messageText = '';
            if (message.text) {
                messageText = message.text.length > 50 
                    ? message.text.substring(0, 50) + '...' 
                    : message.text;
            } else if (message.imageUrl) {
                messageText = 'Sent an image';
            } else if (message.audioUrl) {
                messageText = 'Sent a voice message';
            } else {
                messageText = 'Sent a message';
            }
            
            notification.innerHTML = `
                <div class="notification-content">
                    <img src="${partnerData.profileImage || 'images/default-profile.jpg'}" 
                         alt="${partnerData.name}" class="notification-avatar">
                    <div class="notification-details">
                        <h4>${partnerData.name || 'Unknown'}</h4>
                        <p>${messageText}</p>
                    </div>
                    <button class="notification-close">&times;</button>
                </div>
                <div class="notification-actions">
                    <button class="notification-action view-chat">View Chat</button>
                    <button class="notification-action mark-read">Mark as Read</button>
                </div>
            `;
            
            // Add styles if not already added
            addNotificationStyles();
            
            // Add to page
            document.body.appendChild(notification);
            
            // Set up event listeners
            notification.querySelector('.notification-close').addEventListener('click', () => {
                dismissNotification(notification, partnerId);
            });
            
            notification.querySelector('.view-chat').addEventListener('click', () => {
                window.location.href = `chat.html?id=${partnerId}`;
                dismissNotification(notification, partnerId);
            });
            
            notification.querySelector('.mark-read').addEventListener('click', () => {
                dismissNotification(notification, partnerId, true);
            });
        }
        
        // Show notification with animation
        setTimeout(() => {
            notification.classList.add('show');
        }, 100);
        
        // Set timer to show notification again in 2 minutes if not dismissed
        if (!notificationTimer) {
            startNotificationTimer();
        }
    }

    // Dismiss notification
    function dismissNotification(notification, partnerId, markAsRead = false) {
        notification.classList.remove('show');
        
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
        
        if (markAsRead) {
            dismissedNotifications.add(partnerId);
        }
    }

    // Start notification timer (shows notifications every 2 minutes)
    function startNotificationTimer() {
        notificationTimer = setInterval(() => {
            // Re-show notifications for unread messages that weren't dismissed
            unreadMessages.forEach(async (messageData, partnerId) => {
                // Only show if message is older than 2 minutes and not dismissed
                const messageTime = messageData.timestamp;
                const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
                
                if (messageTime < twoMinutesAgo && !dismissedNotifications.has(partnerId)) {
                    try {
                        const partnerDoc = await db.collection('users').doc(partnerId).get();
                        
                        if (partnerDoc.exists) {
                            const partnerData = partnerDoc.data();
                            showMessageNotification(partnerData, messageData.message, partnerId);
                        }
                    } catch (error) {
                        console.error('Error showing repeated notification:', error);
                    }
                }
            });
        }, 2 * 60 * 1000); // Check every 2 minutes
    }

    // Clear notification timer
    function clearNotificationTimer() {
        if (notificationTimer) {
            clearInterval(notificationTimer);
            notificationTimer = null;
        }
    }

    // Add notification styles to the page
    function addNotificationStyles() {
        if (document.getElementById('message-notification-styles')) return;
        
        const styles = document.createElement('style');
        styles.id = 'message-notification-styles';
        styles.textContent = `
            .message-notification {
                position: fixed;
                top: 20px;
                right: 20px;
                width: 350px;
                background: white;
                border-radius: 10px;
                box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);
                z-index: 10000;
                transform: translateX(400px);
                transition: transform 0.3s ease;
                overflow: hidden;
            }
            
            .message-notification.show {
                transform: translateX(0);
            }
            
            .notification-content {
                display: flex;
                align-items: center;
                padding: 15px;
                border-bottom: 1px solid #eee;
            }
            
            .notification-avatar {
                width: 40px;
                height: 40px;
                border-radius: 50%;
                object-fit: cover;
                margin-right: 15px;
            }
            
            .notification-details {
                flex: 1;
            }
            
            .notification-details h4 {
                margin: 0 0 5px 0;
                font-size: 16px;
                color: #333;
            }
            
            .notification-details p {
                margin: 0;
                font-size: 14px;
                color: #666;
            }
            
            .notification-close {
                background: none;
                border: none;
                font-size: 20px;
                cursor: pointer;
                color: #999;
                padding: 0;
                width: 24px;
                height: 24px;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            
            .notification-close:hover {
                color: #333;
            }
            
            .notification-actions {
                display: flex;
                padding: 10px 15px;
            }
            
            .notification-action {
                flex: 1;
                padding: 8px 12px;
                border: none;
                border-radius: 5px;
                cursor: pointer;
                font-size: 14px;
                margin: 0 5px;
            }
            
            .notification-action.view-chat {
                background-color: #4CAF50;
                color: white;
            }
            
            .notification-action.mark-read {
                background-color: #f0f0f0;
                color: #333;
            }
            
            @media (max-width: 480px) {
                .message-notification {
                    width: calc(100% - 40px);
                    right: 20px;
                    left: 20px;
                }
            }
        `;
        
        document.head.appendChild(styles);
    }

    // Clear all notifications
    function clearAllNotifications() {
        document.querySelectorAll('.message-notification').forEach(notification => {
            notification.classList.remove('show');
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        });
        
        // Clear dismissed notifications
        dismissedNotifications.clear();
        unreadMessages.clear();
    }

    // Initialize the message system when the DOM is loaded
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMessageSystem);
    } else {
        initMessageSystem();
    }

    // Clear notifications when navigating to messages page
    window.addEventListener('load', function() {
        const currentPage = window.location.pathname.split('/').pop().split('.')[0];
        if (currentPage === 'messages') {
            clearAllNotifications();
        }
    });

    // Export functions for potential external use
    window.MessageNotifications = {
        clearAll: clearAllNotifications,
        init: initMessageSystem
    };
})();