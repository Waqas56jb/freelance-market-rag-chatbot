/* Vercel entry: the whole Express app as one serverless function. Files in public/ (widget.js, fonts,
   test-host.html) are served by Vercel's CDN before requests reach this function (see vercel.json). */
import { createApp } from "../src/app.js";

export default createApp();
