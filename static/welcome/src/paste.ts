/** What the paste tab asks for, above the box. */
export const PASTE_GUIDE =
  "Paste a design doc: what the system does, who uses it, its parts and how data moves between them, where data is stored, how people sign in. Don't paste secrets.";

/** The title "Fill in an example" puts in the paste form. */
export const EXAMPLE_TITLE = "Example: Photo sharing service";

/** A short design "Fill in an example" puts in the paste box. */
export const EXAMPLE_DESIGN = [
  "Photo Share lets customers upload photos from the mobile app and share them with friends by link.",
  "Its parts are the mobile app, the Photos API, a photo bucket in object storage, a photos database, and a thumbnail worker that reads jobs from a queue.",
  "The app sends each photo to the Photos API over HTTPS. The API saves the file to the bucket, writes a row to the photos database, and puts a thumbnail job on the queue.",
  "Customers sign in with email and password, and the API checks a session token on every request. Anyone with a share link can view the photo without signing in.",
  "The photos database stores each photo's owner, file name and share link. Photos are kept until the customer deletes them.",
].join("\n\n");
