require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const prisma = require('./prismaClient');
const { authRouter } = require('./routes/auth');
const petitionsRouter = require('./routes/petitions');
const usersRouter = require('./routes/users');
const districtsRouter = require('./routes/districts');
const officersRouter = require('./routes/officers');
const masterItemsRouter = require('./routes/masterItems');
const dashboardRouter = require('./routes/dashboard');
const designationsRouter = require('./routes/designations');
const courtCasesRouter = require('./routes/courtCases');
const generalPetitionsRouter = require('./routes/generalPetitions');

const app = express();
app.set('trust proxy', 1);

// Security headers
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Gzip compression — reduces payload size significantly for 1200+ users
app.use(compression());

// Rate limiting per IP (prevents abuse at scale). A whole office usually reaches the server
// through one shared IP and a single page can make ten or more API calls, so the general limit
// leaves room for everyone in it; sign-in attempts keep the tighter limit.
const rateLimited = (max) => rateLimit({
  windowMs: 60 * 1000,
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down.' }
});
app.use('/api/auth/login', rateLimited(200));
app.use('/api', rateLimited(1000));

// Core middleware — allow frontend on AWS, local dev, and LAN network IPs
const allowedOrigins = [
  'https://lokayuktact.in',
  'http://lokayuktact.in',
  'https://www.lokayuktact.in',
  'http://www.lokayuktact.in',
  'https://lokayukta.duckdns.org',
  'http://lokayukta.duckdns.org',
  'http://13.233.160.230',
  'http://13.233.160.230:5173',
  'http://13.233.160.230:3000',
  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:5000',
];

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  // Allow localhost & 127.0.0.1 on any port
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  // Allow local/private network IPv4 ranges (10.x.x.x, 192.168.x.x, 172.16-31.x.x) on any port
  if (/^http:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(origin)) return true;
  // Allow development mode requests
  if (process.env.NODE_ENV !== 'production') return true;
  return false;
};

app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS: origin ${origin} not allowed`));
    }
  },
  credentials: true,
}));
app.use(express.json({ limit: '2mb' }));

// Routes
app.use('/api/auth', authRouter);
app.use('/api/petitions', petitionsRouter);
app.use('/api/users', usersRouter);
app.use('/api/districts', districtsRouter);
app.use('/api/officers', officersRouter);
app.use('/api/master-items', masterItemsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/designations', designationsRouter);
app.use('/api/court-cases', courtCasesRouter);
app.use('/api/general-petitions', generalPetitionsRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: '17-A Backend is running', timestamp: new Date().toISOString() });
});

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await prisma.$connect();
    console.log('✅ DATABASE CONNECTED SUCCESSFULLY');

    app.listen(PORT, () => {
      console.log(`🚀 Server listening on port ${PORT}`);
      console.log(`📡 Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (error) {
    console.error('❌ DATABASE CONNECTION FAILED');
    console.error(error.message || error);
    process.exit(1);
  }
}

startServer();
