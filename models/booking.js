var mongoose = require("mongoose");

var bookingSchema = new mongoose.Schema({
	house: {
		type: mongoose.Schema.Types.ObjectId,
		ref: "House",
		required: true
	},
	user: {
		type: mongoose.Schema.Types.ObjectId,
		ref: "User",
		required: true
	},
	fullName: {
		type: String,
		required: true,
		trim: true
	},
	email: {
		type: String,
		required: true,
		trim: true,
		lowercase: true
	},
	phone: {
		type: String,
		required: true,
		trim: true
	},
	moveInDate: {
		type: Date,
		required: true
	},
	paymentMethod: {
		type: String,
		enum: ["home", "online"],
		required: true
	},
	paymentMobile: {
		type: String,
		trim: true
	},
	notes: {
		type: String,
		trim: true
	},
	status: {
		type: String,
		enum: ["pending", "confirmed", "cancelled"],
		default: "pending"
	},
	createdAt: {
		type: Date,
		default: Date.now
	}
});

bookingSchema.index({ createdAt: -1 });
bookingSchema.index({ user: 1, house: 1 });

// Auto-confirm any bookings that have been pending for at least 5 minutes
bookingSchema.statics.autoConfirmOverdue = async function() {
	const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
	await this.updateMany(
		{ status: 'pending', createdAt: { $lte: fiveMinutesAgo } },
		{ $set: { status: 'confirmed' } }
	);
};

module.exports = mongoose.model("Booking", bookingSchema);


