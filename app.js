var dotenv = require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bodyParser = require("body-parser");
var app = express();
var House = require("./models/house");
var passport = require("passport");
var LocalStrategy = require("passport-local");
var passportLocalMongoose = require("passport-local-mongoose");
var Comment = require("./models/comment");
var User = require("./models/user");
var methodOverride = require("method-override");
var flash = require("connect-flash");

const port = process.env.PORT || 3000;


// Removes any script tags in the body
// const expressSanitizer = require('express-sanitizer');
// app.use(expressSanitizer());


// Requiring ROUTES
var commentRoutes = require("./routes/comments");
var reviewRoutes = require("./routes/reviews");
var houseRoutes = require("./routes/houses");
var indexRoutes = require("./routes/index");


// mongoose.connect("mongodb://localhost:27017/rent_a_house", {
//     useNewUrlParser: true
// });


// HEROKU SETUP
mongoose.connect("mongodb://localhost:27017/rent_a_pg", {
    useNewUrlParser: true,
    useCreateIndex: true
}).then(() => {
    console.log('Connected to DB!');
}).catch(err => {
    console.log('ERROR:', err.message);
});


app.set("view engine", "ejs");
// Body parser with sane limits
app.use(bodyParser.urlencoded({
    extended: true,
    limit: '1mb'
}));
// Static with basic cache headers for smoother UX
app.use(express.static(__dirname + "/public", { maxAge: '7d', etag: true }));
app.use(methodOverride("_method"));
app.use(flash()); // flash updates
app.locals.moment = require("moment");


// PASSPORT CONFIG
app.use(require("express-session")({
    secret: "Miguel's Secret",
    resave: false,
    saveUninitialized: false
}));

app.use(passport.initialize());
app.use(passport.session());

// passport-local-mongoose config
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// currentUser
app.use((req, res, next) => {
    res.locals.currentUser = req.user;
    res.locals.error = req.flash("error");
    res.locals.success = req.flash("success");
    next();
});

app.use("/", indexRoutes);
app.use("/houses", houseRoutes);
app.use("/houses/:id/reviews", reviewRoutes);
app.use("/houses/:id/comments", commentRoutes);


// Background task: auto-confirm pending bookings older than 5 minutes
const Booking = require('./models/booking');
setInterval(async () => {
    try {
        await Booking.autoConfirmOverdue();
    } catch (e) {
        console.error('Auto-confirm task error:', e);
    }
}, 60 * 1000); // run every minute

// Basic error handler to avoid unhandled exceptions impacting UX
app.use(function(err, req, res, next) {
    console.error('Unhandled error:', err);
    req.flash('error', 'Something went wrong. Please try again.');
    res.status(500);
    try {
        return res.redirect('back');
    } catch (_) {
        return res.redirect('/');
    }
});

// Express listens for requests (Start server)
app.listen(port, () => console.log(`PGFinder starting on port ${port}!`))