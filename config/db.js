const mongoose = require('mongoose');

const connectDB = async () => {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/aipl';

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log(`[DB] MongoDB connected -> ${mongoose.connection.host}/${mongoose.connection.name}`);
  } catch (err) {
    console.error('[DB] MongoDB connection failed:', err.message);
    console.error(
      '[DB] Make sure MongoDB is running locally (mongod) or that MONGO_URI in backend/.env points to a valid MongoDB Atlas cluster.'
    );
    // Do not crash the whole process in dev so the API can still report a clear health-check error.
    if (process.env.NODE_ENV === 'production') process.exit(1);
  }
};

module.exports = connectDB;
