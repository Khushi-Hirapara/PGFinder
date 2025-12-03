var express = require('express');
var router = express.Router();
var House = require('../models/house');
var middleware = require('../middleware');
var Review = require('../models/review');
var Comment = require('../models/comment');
var Booking = require('../models/booking');

// Multer/Cloudinary
var multer = require('multer');
var fs = require('fs');
var path = require('path');

// Ensure uploads directory exists
var uploadsDir = path.join(__dirname, '../public/uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

var storage = multer.diskStorage({
    destination: function(req, file, cb) {
        cb(null, uploadsDir);
    },
    filename: function(req, file, cb) {
        cb(null, Date.now() + '-' + file.originalname);
    }
});
var imageFilter = function(req, file, cb) {
    // accept image files only
    if (!file.originalname.match(/\.(jpg|jpeg|png|gif)$/i)) {
        return cb(new Error('Only image files are allowed!'), false);
    }
    cb(null, true);
};
var upload = multer({
    storage: storage,
    fileFilter: imageFilter,
    limits: { fileSize: 10 * 1024 * 1024, files: 10 }
});

// Accept uploads from both legacy 'image' and new 'images' field names
var uploadImages = upload.fields([
	{ name: 'images', maxCount: 10 },
	{ name: 'image', maxCount: 10 }
]);

//INDEX - Show all houses
router.get('/', function(req, res) {
	var perPage = 8;
	var pageQuery = parseInt(req.query.page);
	var pageNumber = pageQuery ? pageQuery : 1;
	if (req.query.search) {
		// Search
		const regex = new RegExp(escapeRegex(req.query.search), 'gi');
		House.find({
			$or: [
				{
					name: regex
				},
				{
					location: regex
				}
			]
		})
			.skip(perPage * pageNumber - perPage)
			.limit(perPage)
			.exec(function(err, allHouses) {
				House.count({
					$or: [
						{ name: regex },
						{ location: regex }
					]
				}).exec(function(err, count) {
					if (err) {
						req.flash('error', err.message);
						res.redirect('back');
					} else {
						// If fuzzy search not found
						if (allHouses.length < 1) {
							req.flash(
								'error',
								'No houses match that search, please try again.'
							);
							return res.redirect('back');
						}
						res.render('houses/index', {
							houses: allHouses,
							current: pageNumber,
							pages: Math.ceil(count / perPage),
							search: req.query.search
						});
					}
				});
			});
	} else {
		// get all houses from DB
		House.find({})
			.skip(perPage * pageNumber - perPage)
			.limit(perPage)
			.exec(function(err, allHouses) {
				House.count().exec(function(err, count) {
					if (err) {
						console.log(err);
					} else {
						res.render('houses/index', {
							houses: allHouses,
							current: pageNumber,
							pages: Math.ceil(count / perPage),
							search: false
						});
					}
				});
			});
	}
});

// CREATE - Add new houses to DB
router.post('/', middleware.isLoggedIn, uploadImages, (req, res) => {
    // Merge files from both accepted field names
    const filesFromImages = (req.files && Array.isArray(req.files.images)) ? req.files.images : [];
    const filesFromImage = (req.files && Array.isArray(req.files.image)) ? req.files.image : [];
    const allFiles = [...filesFromImages, ...filesFromImage];

    if (allFiles.length === 0) {
        req.flash('error', 'No files uploaded.');
        return res.redirect('back');
    }
    
    // Create array of image paths
    const imagePaths = allFiles.map(file => '/uploads/' + file.filename);
    
    // Set the images array and also set the first image as the main image for backward compatibility
    req.body.house.images = imagePaths;
    req.body.house.image = imagePaths[0]; // First image as main image
    
    req.body.house.author = {
        id: req.user._id,
        username: req.user.username
    };
    // Ensure contact fields are present
    req.body.house.contactName = req.body.house.contactName || req.body.house['contactName'] || req.body.house['contact_name'] || '';
    req.body.house.contactMobile = req.body.house.contactMobile || req.body.house['contactMobile'] || req.body.house['contact_mobile'] || '';
    req.body.house.contactEmail = req.body.house.contactEmail || req.body.house['contactEmail'] || req.body.house['contact_email'] || '';
    
    House.create(req.body.house, function(err, house) {
        if (err) {
            req.flash('error', err.message);
            return res.redirect('back');
        }
        res.redirect('/houses/' + house.id);
    });
});

// NEW - Show form to create new house
router.get('/new', middleware.isLoggedIn, (req, res) => {
	res.render('houses/new');
});

// BOOKING FORM - Show booking page for a house
router.get('/:id/book', middleware.isLoggedIn, (req, res) => {
	House.findById(req.params.id, (err, foundHouse) => {
		if (err || !foundHouse) {
			req.flash('error', 'House not found');
			return res.redirect('back');
		}
		res.render('houses/book', { house: foundHouse });
	});
});

// BOOKING SUBMIT - Handle booking submission
router.post('/:id/book', middleware.isLoggedIn, (req, res) => {
	House.findById(req.params.id, async (err, foundHouse) => {
		if (err || !foundHouse) {
			req.flash('error', 'House not found');
			return res.redirect('back');
		}
		try {
			const {
				fullName,
				email,
				phone,
				moveInDate,
				paymentMethod,
				paymentMobile,
				notes
			} = req.body;

			// Server-side date validation: must be strictly in the future (after today)
			const today = new Date();
			today.setHours(0, 0, 0, 0);
			const parsedMoveIn = moveInDate ? new Date(moveInDate) : null;
			if (!parsedMoveIn || isNaN(parsedMoveIn.getTime())) {
				req.flash('error', 'Date not valid. Please select a valid date.');
				return res.redirect('back');
			}
			const tomorrowStart = new Date(today.getTime() + 24*60*60*1000);
			if (parsedMoveIn.getTime() < tomorrowStart.getTime()) {
				req.flash('error', 'Date not valid. Please select a valid date.');
				return res.redirect('back');
			}

			const booking = new Booking({
				house: foundHouse._id,
				user: req.user._id,
				fullName: (fullName || '').trim(),
				email: (email || '').trim().toLowerCase(),
				phone: (phone || '').trim(),
				moveInDate: parsedMoveIn,
				paymentMethod: paymentMethod === 'online' ? 'online' : 'home',
				paymentMobile: paymentMethod === 'online' ? (paymentMobile || foundHouse.contactMobile || '').trim() : undefined,
				notes: (notes || '').trim(),
				status: 'pending'
			});

			await booking.save();
			console.log('Booking saved:', booking._id.toString());
			req.flash('success', 'Your PG is booked.');
			return res.redirect('/');
		} catch (e) {
			console.error('Booking error:', e);
			req.flash('error', 'Could not complete booking. Please try again.');
			return res.redirect('back');
		}
	});
});

// LIST CURRENT USER BOOKINGS
router.get('/bookings', middleware.isLoggedIn, async (req, res) => {
	try {
		const bookings = await Booking.find({ user: req.user._id })
			.sort({ createdAt: -1 })
			.populate('house');
		res.render('bookings/index', { bookings });
	} catch (e) {
		console.error('Fetch bookings error:', e);
		req.flash('error', 'Unable to load your bookings.');
		return res.redirect('/houses');
	}
});

// CANCEL BOOKING - Only allowed if move-in is at least 30 days away
router.delete('/bookings/:bookingId', middleware.isLoggedIn, async (req, res) => {
	try {
		const booking = await Booking.findOne({ _id: req.params.bookingId, user: req.user._id }).populate('house');
		if (!booking) {
			req.flash('error', 'Booking not found');
			return res.redirect('/houses/bookings');
		}

		if (booking.status === 'cancelled') {
			req.flash('success', 'Booking already cancelled');
			return res.redirect('/houses/bookings');
		}

		const now = new Date();
		now.setHours(0,0,0,0);
		const oneMonthBeforeMoveIn = new Date(booking.moveInDate.getTime());
		oneMonthBeforeMoveIn.setMonth(oneMonthBeforeMoveIn.getMonth() - 1);
		if (now > oneMonthBeforeMoveIn) {
			req.flash('error', 'You can cancel only up to one month before move-in.');
			return res.redirect('/houses/bookings');
		}

		booking.status = 'cancelled';
		await booking.save();
		req.flash('success', 'Booking cancelled');
		return res.redirect('/houses/bookings');
	} catch (e) {
		console.error('Cancel booking error:', e);
		req.flash('error', 'Unable to cancel booking.');
		return res.redirect('/houses/bookings');
	}
});

// SHOW - Shows more info about one house
router.get('/:id', (req, res) => {
	// Find house with provided ID
	House.findById(req.params.id)
		.populate('comments likes')
		.populate({
			path: 'reviews',
			options: {
				sort: {
					createdAt: -1
				}
			}
		})
		.exec(function(err, foundHouse) {
			if (err || !foundHouse) {
				req.flash('error', 'House not found');
				res.redirect('back');
			} else {
				console.log(foundHouse);
				//render show template with that house
				res.render('houses/show', {
					house: foundHouse
				});
			}
		});
});

// EDIT HOUSE ROUTE
router.get('/:id/edit', middleware.checkHouseOwnership, (req, res) => {
	House.findById(req.params.id, (err, foundHouse) => {
		res.render('houses/edit', {
			house: foundHouse
		});
	});
});

// UPDATE HOUSE ROUTE
router.put('/:id', middleware.checkHouseOwnership, uploadImages, (req, res) => {
    House.findById(req.params.id, async function(err, house) {
        if (err) {
            req.flash('error', err.message);
            res.redirect('back');
        } else {
            const filesFromImages = (req.files && Array.isArray(req.files.images)) ? req.files.images : [];
            const filesFromImage = (req.files && Array.isArray(req.files.image)) ? req.files.image : [];
            const allFiles = [...filesFromImages, ...filesFromImage];

            if (allFiles.length > 0) {
                const newImagePaths = allFiles.map(file => '/uploads/' + file.filename);
                house.images = newImagePaths;
                house.image = newImagePaths[0];
            }
            
            house.name = req.body.house.name || house.name;
            house.price = req.body.house.price || house.price;
            house.bedrooms = req.body.house.bedrooms || house.bedrooms;
            house.beds = req.body.house.beds || house.beds;
            house.bathrooms = req.body.house.bathrooms || house.bathrooms;
            house.location = req.body.house.location || house.location;
            house.description = req.body.house.description || house.description;
            house.contactName = req.body.house.contactName || house.contactName;
            house.contactMobile = req.body.house.contactMobile || house.contactMobile;
            house.contactEmail = req.body.house.contactEmail || house.contactEmail;

            // ✅ Update gender field
            house.gender = req.body.house.gender || house.gender;

            house.save();
            req.flash('success', 'Successfully Updated!');
            res.redirect('/houses/' + house._id);
        }
    });
});


// DESTROY HOUSE ROUTE
router.delete('/:id', middleware.checkHouseOwnership, function(req, res) {
	House.findById(req.params.id, function(err, house) {
		if (err) {
			res.redirect('/houses');
		} else {
			// deletes all comments associated with the house
			Comment.remove(
				{
					_id: {
						$in: house.comments
					}
				},
				function(err) {
					if (err) {
						console.log(err);
						return res.redirect('/houses');
					}
					// deletes all reviews associated with the house
					Review.remove(
						{
							_id: {
								$in: house.reviews
							}
						},
						function(err) {
							if (err) {
								console.log(err);
								return res.redirect('/houses');
							}
							//  delete the house
							house.remove();
							req.flash('success', 'House deleted successfully!');
							res.redirect('/houses');
						}
					);
				}
			);
		}
	});
});

// House Like Route
router.post('/:id/like', middleware.isLoggedIn, function(req, res) {
	House.findById(req.params.id, function(err, foundHouse) {
		if (err) {
			console.log(err);
			return res.redirect('/houses');
		}
		// check if req.user._id exists in foundHouse.likes
		var foundUserLike = foundHouse.likes.some(function(like) {
			return like.equals(req.user._id);
		});
		if (foundUserLike) {
			// user already liked, removing like
			foundHouse.likes.pull(req.user._id);
		} else {
			// adding the new user like
			foundHouse.likes.push(req.user);
		}

		foundHouse.save(function(err) {
			if (err) {
				req.flash('error', err.message);
				return res.redirect('/houses');
			}
			return res.redirect('/houses/' + foundHouse._id);
		});
	});
});

function escapeRegex(text) {
	return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

module.exports = router;
