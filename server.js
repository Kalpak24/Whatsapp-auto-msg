const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const xlsx = require('xlsx');
const path = require('path');
const { cleanNumber } = require('./utils');
const { initializeWhatsApp, startCampaign, getClientStatus, logoutClient } = require('./whatsappClient');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Configure Multer for in-memory file uploads
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

// Serve frontend static files
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// Initialize WhatsApp Client with Socket.io instance
initializeWhatsApp(io);

// Socket.IO event handling
io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);

    // On connection, tell the client the current status
    if (getClientStatus()) {
        socket.emit('whatsapp_ready');
    }

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

// API Routes
app.post('/api/upload', upload.single('file'), (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const message = req.body.message;
        if (!message) {
            return res.status(400).json({ error: 'No message provided' });
        }

        // Parse Excel file
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const data = xlsx.utils.sheet_to_json(worksheet, { defval: "" }); // Include empty cells

        const contacts = [];
        const ignored = []; // Keep track of numbers that couldn't be cleaned

        // Find the column that contains something like "Phone Number" or just parse each row
        // Usually, the columns are object keys
        data.forEach((row, index) => {
            // Find the key for phone number ignoring case and spaces
            const keys = Object.keys(row);
            let phoneKey = keys.find(k => k.toLowerCase().includes('phone') || k.toLowerCase().includes('number') || k.toLowerCase().includes('mobile'));

            // If phoneKey isn't explicitly found, it could be cut off like in the image. Let's just look at values or default to common names
            if (!phoneKey) {
                // Heuristic: Check values. The first value that resembles a number
                for (let k of keys) {
                    const clean = cleanNumber(row[k]);
                    if (clean) {
                        phoneKey = k;
                        break;
                    }
                }
            }

            if (phoneKey && row[phoneKey]) {
                const rawPhone = row[phoneKey];
                const formattedPhone = cleanNumber(rawPhone);

                if (formattedPhone) {
                    contacts.push({
                        ...row,
                        originalPhone: rawPhone,
                        formattedPhone: formattedPhone
                    });
                } else {
                    ignored.push({ row: index + 2, rawPhone, reason: 'Invalid format' });
                }
            } else {
                ignored.push({ row: index + 2, reason: 'Phone column missing or empty' });
            }
        });

        res.json({
            success: true,
            totalRows: data.length,
            validContacts: contacts.length,
            ignored: ignored.length,
            contacts: contacts
        });

    } catch (err) {
        console.error('Error processing upload:', err);
        res.status(500).json({ error: 'Failed to process file' });
    }
});

app.post('/api/start-campaign', async (req, res) => {
    try {
        const { contacts, message } = req.body;

        if (!contacts || !contacts.length) {
            return res.status(400).json({ error: 'No valid contacts provided' });
        }
        if (!message) {
            return res.status(400).json({ error: 'No message provided' });
        }
        if (!getClientStatus()) {
            return res.status(400).json({ error: 'WhatsApp client is not ready' });
        }

        const campaignId = 'camp_' + Date.now();

        // Run campaign asynchronously
        startCampaign(contacts, message, campaignId).catch(err => {
            console.error('Campaign error:', err);
        });

        res.json({ success: true, campaignId, message: 'Campaign started' });

    } catch (err) {
        console.error('Error starting campaign:', err);
        res.status(500).json({ error: err.message || 'Failed to start campaign' });
    }
});

app.post('/api/export-failed', (req, res) => {
    try {
        const { failedContacts } = req.body;
        if (!failedContacts || !failedContacts.length) {
            return res.status(400).json({ error: 'No failed contacts provided' });
        }

        const workbook = xlsx.utils.book_new();
        const worksheet = xlsx.utils.json_to_sheet(failedContacts);
        xlsx.utils.book_append_sheet(workbook, worksheet, 'Failed Contacts');

        const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });

        res.setHeader('Content-Disposition', 'attachment; filename="failed_contacts.xlsx"');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buffer);
    } catch (err) {
        console.error('Error exporting failed contacts:', err);
        res.status(500).json({ error: 'Failed to generate Excel file' });
    }
});

app.post('/api/logout', async (req, res) => {
    try {
        const success = await logoutClient();
        if (success) {
            res.json({ success: true, message: 'Logged out successfully' });
        } else {
            res.status(400).json({ error: 'Client not ready or already logged out' });
        }
    } catch (err) {
        console.error('Error logging out:', err);
        res.status(500).json({ error: 'Failed to logout' });
    }
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
