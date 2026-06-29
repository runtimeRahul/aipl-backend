const mongoose = require('mongoose');

const stadiumSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    city: { type: String, required: true },
    state: { type: String, required: true },
    capacity: { type: Number, default: 35000 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Stadium', stadiumSchema);
