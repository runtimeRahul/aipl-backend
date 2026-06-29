const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },

    managedTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },

    role: { type: String, enum: ['user', 'admin'], default: 'user' },

    preferences: {
      darkMode: { type: Boolean, default: true },
      automationLevel: {
        type: String,
        enum: ['manual', 'assisted', 'fully_automatic'],
        default: 'assisted',
      },
    },

    currentSeason: { type: String, default: '2026' },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
