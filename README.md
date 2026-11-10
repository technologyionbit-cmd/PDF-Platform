\# Fileaholic

> **Installation and configuration:** follow [SETUP.md](SETUP.md) (it supersedes the older notes below). Security architecture: [docs/SECURITY_NOTES.md](docs/SECURITY_NOTES.md). PDF engine notes: [docs/PDF_COMPATIBILITY.md](docs/PDF_COMPATIBILITY.md). Brand: [BRAND_GUIDELINES.md](BRAND_GUIDELINES.md).



Fileaholic (formerly OnlinePDFPlatform) is a web-based PDF processing platform that provides users with a collection of tools for creating, editing, converting, organizing, and managing PDF files.



\## Features



\### PDF Tools



The platform includes tools for:



\* Edit PDF

\* Edit PDF Text

\* Merge PDF

\* Split PDF

\* Compress PDF

\* PDF Search \& Highlight

\* PDF to PowerPoint

\* PowerPoint to PDF

\* Remove Blank Pages

\* Add Blank Pages

\* Delete PDF Pages

\* Protect PDF

\* Unlock PDF

\* PDF to Text

\* Add Page Numbers

\* Watermark PDF

\* Organize PDF

\* Resize PDF

\* Edit PDF Metadata

\* Add Image to PDF

\* Sign PDF

\* JPG to PDF

\* PDF to JPG

\* PDF to PNG

\* PDF to Grayscale

\* PDF to Word

\* PNG to PDF

\* Word to PDF

\* Excel to PDF

\* PDF to Excel



\## User Management



The platform supports two main roles:



\### User



A regular user can:



\* Sign in

\* Upload and process PDF files

\* View their own files

\* View their own processing history

\* View their own notifications

\* Download and delete their own files



\### Admin



Administrators can additionally:



\* View the Admin Panel

\* View platform statistics

\* Manage users

\* Change user roles

\* Enable or disable users

\* View user details

\* Send notifications

\* View notification records

\* View Admin Audit Logs



\## Notifications



The system automatically creates notifications for processing results.



\### Successful Processing



A successful job creates a `success` notification containing the tool name and Job ID.



Example:



> Processing Completed



> Your file was successfully processed by Merge PDF.



\### Failed Processing



A failed job creates an `error` notification containing the tool name and error message.



The notification system is designed so that a notification database error does not cause the original PDF processing operation to fail.



\## Processing History



Each processing operation is tracked as a processing job.



The system records information such as:



\* Job ID

\* Tool

\* Status

\* Created date

\* Completed date



Processing jobs are associated with the correct user.



\## Security



The project includes several security measures:



\* User authentication and session validation

\* Role-based Admin authorization

\* User ownership checks for files

\* Protected file downloads

\* Protected upload storage

\* Prepared SQL statements using PDO

\* Firebase credential protection

\* Admin audit logging

\* User-specific files, notifications, and processing history



\## Technology Stack



\### Frontend



\* React

\* Vite

\* JavaScript

\* CSS

\* PDF.js

\* Fabric.js

\* pdf-lib



\### Backend



\* PHP

\* PDO

\* MySQL

\* FPDI

\* FPDF



\### Authentication



\* Firebase Authentication

\* Firebase verification service



\### Development Environment



\* XAMPP

\* Apache

\* MySQL

\* Node.js / npm



\## Requirements



Before running the project, make sure the following are installed:



\* XAMPP

\* PHP

\* MySQL

\* Node.js

\* npm

\* Composer



Required PHP libraries and project dependencies should be installed according to the project configuration.



\## Database Setup



1\. Start Apache and MySQL from XAMPP.

2\. Create the project database:



```text

online\_pdf\_platform

```



3\. Import the required database schema and migrations.

4\. Configure the backend database connection according to the local environment.



Do not commit database passwords or other sensitive credentials to GitHub.



\## Running the Frontend



Open PowerShell in the project directory:



```powershell

cd frontend

npm install

npm run dev

```



The development server normally runs at:



```text

http://localhost:5173/

```



\## Backend



The PHP backend is located in:



```text

backend/api/

```



The frontend communicates with the PHP API through the configured API base URL.



\## Firebase Verification Service



The project includes a Firebase verification service under:



```text

backend/firebase\_service/

```



The Firebase credentials file must remain private and must not be exposed through the web server or committed to GitHub.



The verifier service should be started according to the local development configuration.



\## Testing



The project has been tested for:



\* Authentication

\* User/Admin authorization

\* User data isolation

\* PDF processing

\* File downloads

\* Processing history

\* Notifications

\* Admin user management

\* Admin notifications

\* Admin audit logs

\* Frontend production build

\* PHP syntax



The frontend production build completes successfully using:



```powershell

npm run build

```



\## Project Structure



```text

OnlinePDFPlatform/

│

├── backend/

│   ├── api/

│   ├── config/

│   ├── uploads/

│   └── firebase\_service/

│

├── frontend/

│   ├── src/

│   │   ├── components/

│   │   └── App.jsx

│   ├── package.json

│   └── vite.config.js

│

├── README.md

└── .gitignore

```



\## Local Development



For local development:



1\. Start Apache and MySQL.

2\. Start the Firebase verification service when required.

3\. Open the frontend directory.

4\. Run:



```powershell

npm run dev

```



5\. Open:



```text

http://localhost:5173/

```



\## Important Security Notes



Do not upload the following to a public repository:



\* Firebase private credentials

\* Database passwords

\* API keys

\* Session secrets

\* Local test credentials

\* Sensitive production configuration



The project should be configured with environment-specific credentials before production deployment.



\## Project Status



The project has completed functional testing of the main PDF tools, authentication, authorization, notifications, processing history, file management, Admin Panel, and audit logging.



The current Git branch is:



```text

main

```



The project is maintained in the GitHub repository associated with this project.



