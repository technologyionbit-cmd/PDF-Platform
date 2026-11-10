import { useEffect, useRef, useState } from "react";
import { API_BASE, apiFetch } from "./config";
import PdfEditor from "./components/PdfEditor";
import EditPdfText from "./components/EditPdfText";
import Login from "./components/Login";
import Register from "./components/Register";
import ForgotPassword from "./components/ForgotPassword";
import Dashboard from "./components/Dashboard";
import "./App.css";
import "./dashboard.css";


export const handleSecureDownload = async (url, filename = 'download.pdf') => {
  try {
    // Locally generated files (e.g. the PDF editor export) are blob: URLs.
    if (url && url.startsWith('blob:')) {
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }

    // The backend returns app-relative URLs ("download.php?file=..."). Older records may
    // still hold absolute /backend/uploads/ or .../api/download.php URLs; map them to the
    // authenticated download endpoint of the configured API.
    let finalUrl = url;
    if (finalUrl && finalUrl.includes('/backend/uploads/')) {
      finalUrl = 'download.php?file=' + finalUrl.split('/backend/uploads/')[1];
    } else if (finalUrl && /^https?:\/\/.*\/download\.php\?/.test(finalUrl)) {
      finalUrl = 'download.php?' + finalUrl.split('download.php?')[1];
    }

    const response = await apiFetch(finalUrl);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || "Download failed");
    }
    
    // try to get filename from Content-Disposition if possible
    let finalFilename = filename;
    const disposition = response.headers.get('Content-Disposition');
    if (disposition && disposition.indexOf('attachment') !== -1) {
      const filenameRegex = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/;
      const matches = filenameRegex.exec(disposition);
      if (matches != null && matches[1]) {
        finalFilename = matches[1].replace(/['"]/g, '');
      }
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = finalFilename;
    document.body.appendChild(a);
    a.click();
    
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(objectUrl);
    }, 100);
    
  } catch (error) {
    console.error("Secure download error:", error);
    alert("Failed to download file securely: " + error.message);
  }
};


function App() {
  const fileInputRef = useRef(null);
  const imagePdfPdfInputRef = useRef(null);
  const imagePdfImageInputRef = useRef(null);
  const signPdfInputRef = useRef(null);
  const signImageInputRef = useRef(null);

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [dragging, setDragging] = useState(false);

  const [processing, setProcessing] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [downloadUrl, setDownloadUrl] = useState("");
  const [downloadText, setDownloadText] = useState("");

  const [activeTool, setActiveTool] = useState("");

  const [jpgFiles, setJpgFiles] = useState([]);
  const [wordFiles, setWordFiles] = useState([]);
  const [powerPointFiles, setPowerPointFiles] = useState([]);
  const [excelFiles, setExcelFiles] = useState([]);
  const [pngFiles, setPngFiles] = useState([]);

  const [startPage, setStartPage] = useState(1);
  const [endPage, setEndPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [rotationAngle, setRotationAngle] = useState(90);
  const [pdfPassword, setPdfPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState(null);
  const [searchPdfUrl, setSearchPdfUrl] = useState("");
  const [currentSearchMatchIndex, setCurrentSearchMatchIndex] = useState(0);
  const searchPdfUrlRef = useRef("");
  const [pagesToDelete, setPagesToDelete] = useState("");
  const [blankPagePlacement, setBlankPagePlacement] = useState("before");
  const [blankPagePosition, setBlankPagePosition] = useState(1);
  const [blankPageCount, setBlankPageCount] = useState(1);
  const [watermarkText, setWatermarkText] = useState("");
  const [pageNumberStart, setPageNumberStart] = useState(1);
  const [pageNumberPosition, setPageNumberPosition] = useState("center");
  const [pageOrder, setPageOrder] = useState("");
  const [resizeMode, setResizeMode] = useState("original");
  const [metadataTitle, setMetadataTitle] = useState("");
  const [metadataAuthor, setMetadataAuthor] = useState("");
  const [metadataSubject, setMetadataSubject] = useState("");
  const [metadataKeywords, setMetadataKeywords] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [signatureFile, setSignatureFile] = useState(null);
  const [signPageNumber, setSignPageNumber] = useState(1);
  const [signPosition, setSignPosition] = useState("bottom_right");
  const [signatureWidth, setSignatureWidth] = useState(50);
  const [currentView, setCurrentView] = useState("home"); // "home", "login", "register", "dashboard"
  const [user, setUser] = useState(null);
  const [authView, setAuthView] = useState({ verifyEmail: '' });

  // The session lives in an HttpOnly cookie; ask the server who we are.
  useEffect(() => {
    let cancelled = false;
    apiFetch(`${API_BASE}/me.php`)
      .then((response) => response.json().then((data) => ({ response, data })))
      .then(({ response, data }) => {
        if (!cancelled) setUser(response.ok && data.success ? data.user : null);
      })
      .catch((err) => console.error("Auth error", err));
    return () => { cancelled = true; };
  }, []);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
    setCurrentView('dashboard');
  };

  const showLogin = () => { setAuthView({ verifyEmail: '' }); setCurrentView('login'); };
  const showRegister = () => { setAuthView({ verifyEmail: '' }); setCurrentView('register'); };
  const showVerification = (email) => { setAuthView({ verifyEmail: email }); setCurrentView('register'); };

  const handleLogout = async () => {
    try {
      await apiFetch(`${API_BASE}/logout.php`, { method: 'POST' });
    } catch (e) {
      console.error(e);
    }
    setUser(null);
    setCurrentView('home');
  };


  // =====================================================
  // Reset result
  // =====================================================

  const clearResult = () => {
    setMessage("");
    setError("");
    setDownloadUrl("");
    setDownloadText("");
  };

  const clearSearchViewer = () => {
    if (searchPdfUrlRef.current) {
      URL.revokeObjectURL(searchPdfUrlRef.current);
      searchPdfUrlRef.current = "";
    }

    setSearchPdfUrl("");
    setCurrentSearchMatchIndex(0);
  };

  useEffect(() => {
    return () => {
      if (searchPdfUrlRef.current) {
        URL.revokeObjectURL(searchPdfUrlRef.current);
      }
    };
  }, []);

  // =====================================================
  // Handle Files
  // =====================================================

  const handleFiles = (files) => {
    const newFiles = Array.from(files).filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    if (newFiles.length === 0) {
      setError("Please select PDF files only.");
      return;
    }

    clearResult();

    if (activeTool === "pdf_search") {
      clearSearchViewer();
      setSearchResults(null);
    }

    setSelectedFiles((prevFiles) => [
      ...prevFiles,
      ...newFiles,
    ]);

    // If one PDF is selected, prepare split values
    if (newFiles.length === 1) {
      setStartPage(1);
      setEndPage(1);
      setTotalPages(0);
    }
  };

  // =====================================================
  // =====================================================
  // Handle JPG / PNG Files
  // =====================================================

  const handleJpgFiles = (files) => {
    const newImages = Array.from(files).filter(
      (file) =>
        file.type === "image/jpeg" ||
        file.type === "image/png" ||
        file.name.toLowerCase().endsWith(".jpg") ||
        file.name.toLowerCase().endsWith(".jpeg") ||
        file.name.toLowerCase().endsWith(".png")
    );

    if (newImages.length === 0) {
      setError("Please select JPG or PNG images only.");
      return;
    }

    clearResult();

    setJpgFiles((prevFiles) => [
      ...prevFiles,
      ...newImages,
    ]);
  };
  // File Input
  // =====================================================

  // =====================================================
  // Handle Word Files
  // =====================================================

  const handleWordFiles = (files) => {
    const newDocs = Array.from(files).filter(
      (file) =>
        file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        file.type === "application/msword" ||
        file.name.toLowerCase().endsWith(".docx") ||
        file.name.toLowerCase().endsWith(".doc")
    );

    if (newDocs.length === 0) {
      setError("Please select Word documents (.doc or .docx) only.");
      return;
    }

    clearResult();

    setWordFiles((prevFiles) => [
      ...prevFiles,
      ...newDocs,
    ]);
  };

  const handlePowerPointFiles = (files) => {
    const newFiles = Array.from(files).filter(
      (file) =>
        file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
        file.name.toLowerCase().endsWith(".pptx")
    );

    if (newFiles.length !== 1) {
      setError("Please select exactly 1 PowerPoint (.pptx) file.");
      return;
    }

    clearResult();
    setPowerPointFiles(newFiles);
  };

  // =====================================================


  // =====================================================
  // Handle Excel Files
  // =====================================================

  const handleExcelFiles = (files) => {
    const newDocs = Array.from(files).filter(
      (file) =>
        file.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
        file.type === "application/vnd.ms-excel" ||
        file.name.toLowerCase().endsWith(".xlsx") ||
        file.name.toLowerCase().endsWith(".xls")
    );

    if (newDocs.length === 0) {
      setError("Please select Excel documents (.xls or .xlsx) only.");
      return;
    }

    clearResult();

    setExcelFiles((prevFiles) => [
      ...prevFiles,
      ...newDocs,
    ]);
  };

  // Handle PNG Files
  // =====================================================

  const handlePngFiles = (files) => {
    const newImages = Array.from(files).filter(
      (file) =>
        file.type === "image/png" ||
        file.name.toLowerCase().endsWith(".png")
    );

    if (newImages.length === 0) {
      setError("Please select PNG images only.");
      return;
    }

    clearResult();

    setPngFiles((prevFiles) => [
      ...prevFiles,
      ...newImages,
    ]);
  };

  // =====================================================
  // Convert JPG / PNG to PDF
  // =====================================================

  // =====================================================
  // Drag & Drop
  // =====================================================

  const handleDrop = (event) => {
    event.preventDefault();

    setDragging(false);

    if (activeTool === "jpg_to_pdf") {
      handleJpgFiles(event.dataTransfer.files);
    } else if (activeTool === "png_to_pdf") {
      handlePngFiles(event.dataTransfer.files);
    } else if (activeTool === "word_to_pdf") {
      handleWordFiles(event.dataTransfer.files);
    } else if (activeTool === "powerpoint_to_pdf") {
      handlePowerPointFiles(event.dataTransfer.files);
    } else if (activeTool === "excel_to_pdf") {
      handleExcelFiles(event.dataTransfer.files);
    } else if (activeTool === "image_to_pdf") {
      handleImagePdfFiles(event.dataTransfer.files);
    } else if (activeTool === "sign") {
      handleSignFiles(event.dataTransfer.files);
    } else {
      handleFiles(event.dataTransfer.files);
    }
  };

  // =====================================================
  // Remove File
  // =====================================================

  const removeFile = (index) => {
    if (activeTool === "pdf_search") {
      clearSearchViewer();
      setSearchResults(null);
    }

    setSelectedFiles((prevFiles) =>
      prevFiles.filter(
        (_, fileIndex) => fileIndex !== index
      )
    );

    clearResult();

    setTotalPages(0);
    setStartPage(1);
    setEndPage(1);
  };

  const removeJpgFile = (index) => {
    setJpgFiles((prevFiles) =>
      prevFiles.filter((_, fileIndex) => fileIndex !== index)
    );
    clearResult();
  };

  const removeWordFile = (index) => {
    setWordFiles((prevFiles) =>
      prevFiles.filter((_, fileIndex) => fileIndex !== index)
    );
    clearResult();
  };

  const removePowerPointFile = (index) => {
    setPowerPointFiles((prevFiles) =>
      prevFiles.filter((_, fileIndex) => fileIndex !== index)
    );
    clearResult();
  };

  const removePngFile = (index) => {
    setPngFiles((prevFiles) =>
      prevFiles.filter((_, fileIndex) => fileIndex !== index)
    );
    clearResult();
  };


  // =====================================================
  // Clear Files
  // =====================================================

  const clearFiles = () => {
    setSelectedFiles([]);
    setJpgFiles([]);
    setWordFiles([]);
    setPowerPointFiles([]);
    setExcelFiles([]);
    setPngFiles([]);
    setImageFile(null);
    setSignatureFile(null);

    clearResult();

    setTotalPages(0);
    setStartPage(1);
    setEndPage(1);
  };

  // =====================================================
  // Format File Size
  // =====================================================

  const formatFileSize = (bytes) => {
    if (bytes === 0) {
      return "0 Bytes";
    }

    const units = [
      "Bytes",
      "KB",
      "MB",
      "GB",
    ];

    const index = Math.floor(
      Math.log(bytes) / Math.log(1024)
    );

    return `${(
      bytes / Math.pow(1024, index)
    ).toFixed(2)} ${units[index]}`;
  };

  // =====================================================
  // FILE INPUT CHANGE
  // =====================================================

  const handleFileChange = (event) => {
    const files = Array.from(event.target.files || []);

    if (files.length === 0) {
      return;
    }

    if (activeTool === "jpg_to_pdf") {
      handleJpgFiles(files);
    } else if (activeTool === "png_to_pdf") {
      handlePngFiles(files);
    } else if (activeTool === "word_to_pdf") {
      handleWordFiles(files);
    } else if (activeTool === "powerpoint_to_pdf") {
      handlePowerPointFiles(files);
    } else if (activeTool === "excel_to_pdf") {
      handleExcelFiles(files);
    } else if (activeTool === "image_to_pdf") {
      handleImagePdfFiles(files);
    } else if (activeTool === "sign") {
      handleSignFiles(files);
    } else {
      handleFiles(files);
    }

    event.target.value = "";
  };
  // =====================================================
  // MERGE PDF
  // =====================================================

  const mergePDFs = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length < 2) {
      setError(
        "Please select at least 2 PDF files to merge."
      );

      return;
    }

    setProcessing(true);

    setMessage(
      "Merging your PDF files..."
    );

    try {
      const formData = new FormData();

      pdfFiles.forEach((file) => {
        formData.append(
          "files[]",
          file
        );
      });

      const headers = {};

      const response = await apiFetch(`${API_BASE}/merge.php`,
        {
          method: "POST",
          headers: headers,
          body: formData,
        }
      );

      const text =
        await response.text();

      let data;

      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response."
        );
      }

      if (
        !response.ok ||
        !data.success
      ) {
        throw new Error(
          data.message ||
            "PDF merge failed."
        );
      }

      setMessage(
        "PDF files merged successfully!"
      );

      setDownloadUrl(
        data.download_url
      );

      setDownloadText(
        "Download Merged PDF"
      );

    } catch (err) {
      console.error(
        "Merge Error:",
        err
      );

      setMessage("");

      setError(
        err.message ||
          "Unable to connect to the server."
      );

    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // COMPRESS PDF
  // =====================================================

  // =====================================================
  // COMPRESS PDF
  // =====================================================

  const compressPDF = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to compress.");
      return;
    }

    setProcessing(true);
    setMessage("Compressing your PDF file...");

    try {
      const formData = new FormData();

      formData.append("file", pdfFiles[0]);

      const headers = {};

      const response = await apiFetch(`${API_BASE}/compress.php`,
        {
          method: "POST",
          headers: headers,
          body: formData,
        }
      );

      const text = await response.text();

      let data;

      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("Server returned an invalid response.");
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "PDF compression failed."
        );
      }

      setMessage("PDF compressed successfully!");

      setDownloadUrl(data.download_url);
      setDownloadText("Download Compressed PDF");

    } catch (err) {
      console.error("Compress Error:", err);

      setMessage("");

      setError(
        err.message ||
          "Unable to connect to the server."
      );

    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // REMOVE BLANK PAGES
  // =====================================================

  const removeBlankPages = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to remove blank pages.");
      return;
    }

    setProcessing(true);
    setError("");
    setDownloadUrl("");
    setDownloadText("");
    setMessage("Checking your PDF for visually blank pages...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);

      const headers = {};

      const response = await apiFetch(`${API_BASE}/remove_blank_pages.php`, {
        method: "POST",
        headers: headers,
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to remove blank pages.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url || "");
      setDownloadText(data.download_text || "");
    } catch (err) {
      console.error("Remove Blank Pages Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const pdfToPowerPoint = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to convert to PowerPoint.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Converting your PDF to PowerPoint...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);

      const headers = {};

      const response = await apiFetch(`${API_BASE}/pdf_to_powerpoint.php`, {
        method: "POST",
        headers,
        body: formData,
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF to PowerPoint conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url || "");
      setDownloadText(data.download_text || "Download PowerPoint File");
    } catch (err) {
      console.error("PDF to PowerPoint Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // PDF SEARCH
  // =====================================================

  const searchPdf = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();
    clearSearchViewer();
    setSearchResults(null);

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to search.");
      return;
    }

    if (!searchTerm.trim()) {
      setError("Please enter a word or phrase to search for.");
      return;
    }

    setProcessing(true);
    setMessage("Searching extracted PDF text...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);
      formData.append("search_term", searchTerm);

      const response = await apiFetch(`${API_BASE}/search_pdf.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF search failed.");
      }

      setMessage(data.message);
      setSearchResults(data);

      if (data.total_matches > 0) {
        const pdfUrl = URL.createObjectURL(pdfFiles[0]);
        searchPdfUrlRef.current = pdfUrl;
        setSearchPdfUrl(pdfUrl);
        setCurrentSearchMatchIndex(0);
      }
    } catch (err) {
      console.error("PDF Search Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // SPLIT PDF
  // =====================================================

  const splitPDF = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to split.");
      return;
    }

    if (startPage < 1) {
      setError("Start page must be at least 1.");
      return;
    }

    if (endPage < startPage) {
      setError(
        "End page must be greater than or equal to start page."
      );
      return;
    }

    if (totalPages > 0 && startPage > totalPages) {
      setError(
        `Start page cannot exceed ${totalPages}.`
      );
      return;
    }

    if (totalPages > 0 && endPage > totalPages) {
      setError(
        `End page cannot exceed ${totalPages}.`
      );
      return;
    }

    setProcessing(true);
    setMessage("Splitting your PDF file...");

    try {
      const formData = new FormData();

      formData.append("file", pdfFiles[0]);
      formData.append("start_page", String(startPage));
      formData.append("end_page", String(endPage));

      const headers = {};

      const response = await apiFetch(`${API_BASE}/split.php`,
        {
          method: "POST",
          headers: headers,
          body: formData,
        }
      );

      const text = await response.text();

      let data;

      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "PDF split failed."
        );
      }

      if (data.total_pages) {
        setTotalPages(Number(data.total_pages));
      }

      setMessage("PDF split successfully!");

      setDownloadUrl(data.download_url);
      setDownloadText("Download Split PDF");

    } catch (err) {
      console.error("Split Error:", err);

      setMessage("");

      setError(
        err.message ||
          "Unable to connect to the server."
      );

    } finally {
      setProcessing(false);
    }
  };
  // =====================================================
  // DELETE PDF PAGES
  // =====================================================

  const deletePdfPages = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to delete pages.");
      return;
    }

    const input = pagesToDelete.trim();

    if (!input) {
      setError("Please enter the page numbers you want to delete.");
      return;
    }

    const pages = new Set();
    const parts = input.split(",");

    for (const part of parts) {
      const value = part.trim();
      if (!value) continue;

      if (/^\d+$/.test(value)) {
        pages.add(Number(value));
        continue;
      }

      const rangeMatch = value.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        if (start < 1 || end < start) {
          setError(`Invalid page range: ${value}`);
          return;
        }
        for (let page = start; page <= end; page += 1) {
          pages.add(page);
        }
        continue;
      }

      setError(`Invalid page value: ${value}. Use numbers like 2,4,7 or ranges like 2-4.`);
      return;
    }

    const pageList = Array.from(pages).sort((a, b) => a - b);

    if (pageList.length === 0) {
      setError("Please enter at least one valid page number.");
      return;
    }

    if (totalPages > 0 && pageList.some((page) => page > totalPages)) {
      setError(`Page number cannot exceed ${totalPages}.`);
      return;
    }

    if (totalPages > 0 && pageList.length >= totalPages) {
      setError("You cannot delete all pages from the PDF.");
      return;
    }

    setProcessing(true);
    setMessage("Deleting selected PDF pages...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);
      formData.append("pages", pageList.join(","));

      const response = await apiFetch(`${API_BASE}/delete_pages.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const text = await response.text();
      let data;


      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response. Raw output: " +
            text.substring(0, 200) + "..."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Failed to delete PDF pages.");
      }

      if (data.total_pages) {
        setTotalPages(Number(data.total_pages));
      }

      setMessage(data.message || "Selected PDF pages deleted successfully!");
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download PDF Without Deleted Pages");
    } catch (err) {
      console.error("Delete Pages Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const watermarkPdf = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to watermark.");
      return;
    }

    const text = watermarkText.trim();

    if (!text) {
      setError("Please enter watermark text.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Adding watermark to your PDF...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("watermark_text", text);

      const response = await apiFetch(`${API_BASE}/watermark.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF watermarking failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Watermarked PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const protectPdf = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to protect.");
      return;
    }

    if (!pdfPassword.trim()) {
      setError("Please enter a password.");
      return;
    }

    if (pdfPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Protecting your PDF...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("password", pdfPassword);

      const response = await apiFetch(`${API_BASE}/protect.php`, {
        method: "POST",
        headers: {
          },
          body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF protection failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Protected PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const unlockPdf = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to unlock.");
      return;
    }

    if (!pdfPassword.trim()) {
      setError("Please enter the PDF password.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Unlocking your PDF...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("password", pdfPassword);

      const response = await apiFetch(`${API_BASE}/unlock.php`, {
        method: "POST",
        headers: {
          },
          body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message ||
            "Unable to unlock the PDF with the supplied password."
        );
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Unlocked PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const pdfToText = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to convert.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Extracting text from your PDF...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);

      const response = await apiFetch(`${API_BASE}/pdf_to_text.php`, {
        method: "POST",
        headers: {
          },
          body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "PDF text extraction failed."
        );
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Extracted Text");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const addPageNumbers = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file.");
      return;
    }

    if (pageNumberStart < 1) {
      setError("Starting number must be at least 1.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Adding page numbers to your PDF...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("start_number", String(pageNumberStart));
      formData.append("position", pageNumberPosition);

      const response = await apiFetch(`${API_BASE}/page_numbers.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Failed to add page numbers.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Numbered PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const organizePdf = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file.");
      return;
    }

    if (!pageOrder.trim()) {
      setError("Please enter a new page order.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Organizing your PDF pages...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("page_order", pageOrder.trim());

      const response = await apiFetch(`${API_BASE}/organize.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF organization failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Organized PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const resizePdf = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Resizing your PDF...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("resize_mode", resizeMode);

      const response = await apiFetch(`${API_BASE}/resize.php`, {
        method: "POST",
        headers: {
          },
          body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF resize failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Resized PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };


  const editPdfMetadata = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file.");
      return;
    }

    if (
      !metadataTitle.trim() &&
      !metadataAuthor.trim() &&
      !metadataSubject.trim() &&
      !metadataKeywords.trim()
    ) {
      setError("Please provide at least one metadata field.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Updating PDF metadata...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("title", metadataTitle);
      formData.append("author", metadataAuthor);
      formData.append("subject", metadataSubject);
      formData.append("keywords", metadataKeywords);

      const response = await apiFetch(`${API_BASE}/metadata.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF metadata update failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Metadata PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const imageToPdf = async () => {
    if (selectedFiles.length !== 1 || !imageFile) {
      setError("Please select exactly 1 PDF and 1 JPG, JPEG, or PNG image.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Converting your image to PDF...");

    try {
      const formData = new FormData();
      formData.append("pdf_file", selectedFiles[0]);
      formData.append("image_file", imageFile);

      const response = await apiFetch(`${API_BASE}/image_to_pdf.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Image to PDF conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Image PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const signPdf = async () => {
    if (selectedFiles.length !== 1 || !signatureFile) {
      setError("Please select exactly 1 PDF and 1 signature image.");
      return;
    }

    if (signPageNumber < 1 || signatureWidth <= 0) {
      setError("Please enter a valid page number and signature width.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Adding visual signature to your PDF...");

    try {
      const formData = new FormData();
      formData.append("pdf_file", selectedFiles[0]);
      formData.append("signature_file", signatureFile);
      formData.append("page_number", String(signPageNumber));
      formData.append("position", signPosition);
      formData.append("signature_width", String(signatureWidth));

      const response = await apiFetch(`${API_BASE}/sign.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF signing failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Signed PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const handleImageFile = (files) => {
    const file = Array.from(files).find((candidate) => {
      const name = candidate.name.toLowerCase();
      return (
        candidate.type === "image/jpeg" ||
        candidate.type === "image/png" ||
        name.endsWith(".jpg") ||
        name.endsWith(".jpeg") ||
        name.endsWith(".png")
      );
    });

    if (!file) {
      setError("Please select one JPG, JPEG, or PNG image.");
      return;
    }

    clearResult();
    setImageFile(file);
  };

  const handleImagePdfPdfFile = (files) => {
    const pdfFile = Array.from(files).find(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    if (!pdfFile) {
      setError("Please select one PDF file.");
      return;
    }

    clearResult();
    setSelectedFiles([pdfFile]);
  };

  const handleImagePdfFiles = (files) => {
    handleImagePdfPdfFile(files);
    handleImageFile(files);
  };

  const handleSignPdfFile = (files) => {
    const pdfFile = Array.from(files).find(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    if (!pdfFile) {
      setError("Please select one PDF file.");
      return;
    }

    clearResult();
    setSelectedFiles([pdfFile]);
  };

  const handleSignatureFile = (files) => {
    const file = Array.from(files).find((candidate) => {
      const name = candidate.name.toLowerCase();
      return (
        candidate.type === "image/jpeg" ||
        candidate.type === "image/png" ||
        name.endsWith(".jpg") ||
        name.endsWith(".jpeg") ||
        name.endsWith(".png")
      );
    });

    if (!file) {
      setError("Please select one JPG, JPEG, or PNG signature image.");
      return;
    }

    clearResult();
    setSignatureFile(file);
  };

  const handleSignFiles = (files) => {
    handleSignPdfFile(files);
    handleSignatureFile(files);
  };

  const addBlankPages = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to add blank pages.");
      return;
    }

    if (!Number.isInteger(blankPageCount) || blankPageCount < 1 || blankPageCount > 50) {
      setError("Blank page count must be between 1 and 50.");
      return;
    }

    if (
      blankPagePlacement !== "end" &&
      (!Number.isInteger(blankPagePosition) || blankPagePosition < 1)
    ) {
      setError("Please enter a valid page number.");
      return;
    }

    setProcessing(true);
    setMessage("Adding blank pages to your PDF...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);
      formData.append("placement", blankPagePlacement);
      formData.append("blank_page_count", String(blankPageCount));

      if (blankPagePlacement !== "end") {
        formData.append("position_page", String(blankPagePosition));
      }

      const response = await apiFetch(`${API_BASE}/add_blank_pages.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to add blank pages.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download PDF With Blank Pages");
    } catch (err) {
      console.error("Add Blank Pages Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // Open Tool
  // =====================================================

  const handleToolClick = (tool) => {
  setActiveTool(tool);

  clearSearchViewer();

  setMessage("");
  setError("");
  setDownloadUrl("");
  setDownloadText("");

  document.getElementById("upload")?.scrollIntoView({
    behavior: "smooth",
  });

  if (tool === "merge") {
    setMessage("Select at least 2 PDF files.");
  }

  if (tool === "split") {
    setMessage("Select 1 PDF file and choose the page range.");
    setStartPage(1);
    setEndPage(1);
  }

  if (tool === "compress") {
    setMessage("Select 1 PDF file to compress.");
  }

  if (tool === "remove_blank_pages") {
    setMessage("Select 1 PDF file to remove visually blank pages.");
  }

  if (tool === "pdf_to_powerpoint") {
    setMessage("Select 1 PDF file to convert into PowerPoint slides.");
  }

  if (tool === "pdf_search") {
    setMessage("Select 1 PDF file and enter a word or phrase to search.");
    setSearchTerm("");
    setSearchResults(null);
  }

  if (tool === "delete_pages") {
    setMessage("Select 1 PDF file and enter the pages you want to delete.");
    setPagesToDelete("");
    setTotalPages(0);
  }

  if (tool === "add_blank_pages") {
    setMessage("Select 1 PDF file and choose where to add blank pages.");
    setBlankPagePlacement("before");
    setBlankPagePosition(1);
    setBlankPageCount(1);
  }

  if (tool === "watermark") {
    setMessage("Select 1 PDF file and enter watermark text.");
    setWatermarkText("");
  }

  if (tool === "protect") {
    setMessage("Select 1 PDF file and enter a password.");
    setPdfPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  }

  if (tool === "unlock") {
    setMessage("Select 1 PDF file and enter its password.");
    setPdfPassword("");
    setShowPassword(false);
  }

  if (tool === "pdf_to_text") {
    setMessage("Select 1 PDF file to extract its text.");
  }

  if (tool === "page_numbers") {
    setMessage("Select 1 PDF file to add page numbers.");
    setPageNumberStart(1);
    setPageNumberPosition("center");
  }

  if (tool === "organize") {
    setMessage("Select 1 PDF file and enter its new page order.");
    setPageOrder("");
  }

  if (tool === "resize") {
    setMessage("Select 1 PDF file and choose a page size.");
    setResizeMode("original");
  }


  if (tool === "metadata") {
    setMessage("Select 1 PDF file and provide metadata.");
    setMetadataTitle("");
    setMetadataAuthor("");
    setMetadataSubject("");
    setMetadataKeywords("");
  }

  if (tool === "image_to_pdf") {
    setMessage("Select one JPG, JPEG, or PNG image to convert.");
    setSelectedFiles([]);
    setImageFile(null);
  }

  if (tool === "sign") {
    setMessage("Select 1 PDF and 1 signature image.");
    setSelectedFiles([]);
    setSignatureFile(null);
    setSignPageNumber(1);
    setSignPosition("bottom_right");
    setSignatureWidth(50);
  }
  

  if (tool === "jpg_to_pdf") {
    setMessage("Select JPG or PNG images to convert.");
  }

  if (tool === "pdf_to_jpg") {
    setMessage("Select 1 PDF file to convert to JPG.");
  }

  if (tool === "pdf_to_png") {
    setMessage("Select 1 PDF file to convert to PNG.");
  }

  if (tool === "pdf_to_grayscale") {
    setMessage("Select 1 PDF file to convert to grayscale.");
  }

  if (tool === "pdf_to_word") {
    setMessage("Select 1 PDF file to convert to Word (.docx).");
  }

  if (tool === "rotate") {
    setRotationAngle(90);
    setMessage("Select 1 PDF file, then choose its rotation angle.");
  }

  if (tool === "word_to_pdf") {
    setMessage("Select 1 Word document (.doc or .docx) to convert to PDF.");
  }

  if (tool === "powerpoint_to_pdf") {
    setMessage("Select 1 PowerPoint (.pptx) file to convert to PDF.");
  }


  if (tool === "excel_to_pdf") {
    setMessage("Select 1 Excel document (.xls or .xlsx) to convert to PDF.");
  }

  if (tool === "pdf_to_excel") {
    setMessage("Select 1 PDF file to convert to Excel (.xlsx).");
  }

  if (tool === "png_to_pdf") {
    setMessage("Select PNG images to convert to PDF.");
  }
};


  // =====================================================
  // JPG TO PDF
  // =====================================================

  const convertJpgToPdf = async () => {

    if (jpgFiles.length === 0) {
      setError("Please select at least one JPG or PNG image.");
      return;
    }

    setProcessing(true);
    clearResult();

    try {

      const formData = new FormData();

      jpgFiles.forEach((file) => {
        formData.append("files[]", file);
      });

      const response = await apiFetch(`${API_BASE}/jpg_to_pdf.php`,
        {
          method: "POST",
          headers: {
          },
          body: formData,
        }
      );

      const text = await response.text();

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response. Raw output: " +
            text.substring(0, 200) + "..."
        );
      }

      if (!data.success) {
        throw new Error(
          data.message || "Failed to convert images to PDF."
        );
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText("Download JPG to PDF");

    } catch (err) {

      setError(
        err.message || "JPG to PDF conversion failed."
      );

    } finally {

      setProcessing(false);

    }
  };

  // =====================================================
  // PNG TO PDF
  // =====================================================

  const convertPngToPdf = async () => {

    if (pngFiles.length === 0) {
      setError("Please select at least one PNG image.");
      return;
    }

    setProcessing(true);
    clearResult();

    try {

      const formData = new FormData();

      pngFiles.forEach((file) => {
        formData.append("files[]", file);
      });

      const response = await apiFetch(`${API_BASE}/png_to_pdf.php`,
        {
          method: "POST",
          headers: {
          },
          body: formData,
        }
      );

      const text = await response.text();

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response. Raw output: " +
            text.substring(0, 200) + "..."
        );
      }

      if (!data.success) {
        throw new Error(
          data.message || "Failed to convert PNG to PDF."
        );
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText("Download PDF Document");

    } catch (err) {

      setError(
        err.message || "PNG to PDF conversion failed."
      );

    } finally {

      setProcessing(false);

    }
  };

  // =====================================================
  // PDF TO JPG
  // =====================================================

  const convertPdfToJpg = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to convert.");
      return;
    }

    setProcessing(true);
    setMessage("Converting your PDF file to JPG images...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);

      const response = await apiFetch(`${API_BASE}/pdf_to_jpg.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const text = await response.text();

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response. Raw output: " +
            text.substring(0, 200) + "..."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF to JPG conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download JPG Images");
    } catch (err) {
      console.error("PDF to JPG Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // PDF TO PNG
  // =====================================================

  const convertPdfToPng = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to convert.");
      return;
    }

    setProcessing(true);
    setMessage("Converting your PDF file to PNG images...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);

      const response = await apiFetch(`${API_BASE}/pdf_to_png.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const text = await response.text();

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response. Raw output: " +
            text.substring(0, 200) + "..."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF to PNG conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download PNG Images");
    } catch (err) {
      console.error("PDF to PNG Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // PDF TO WORD
  // =====================================================

  const convertPdfToGrayscale = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to convert.");
      return;
    }

    setProcessing(true);
    setMessage("Converting your PDF file to grayscale...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);

      const response = await apiFetch(`${API_BASE}/pdf_to_grayscale.php`, {
        method: "POST",
        headers: {
        },
        body: formData,
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF grayscale conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Grayscale PDF");
    } catch (err) {
      console.error("PDF to Grayscale Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const convertPdfToWord = async () => {
    const pdfFiles = selectedFiles.filter(
      (file) =>
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    );

    clearResult();

    if (pdfFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to convert.");
      return;
    }

    setProcessing(true);
    setMessage("Converting your PDF file to Word. This may take a moment...");

    try {
      const formData = new FormData();
      formData.append("file", pdfFiles[0]);

      const headers = {};

      const response = await apiFetch(`${API_BASE}/pdf_to_word.php`, {
        method: "POST",
        headers,
        body: formData,
      });

      const text = await response.text();

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response. Raw output: " +
            text.substring(0, 200) + "..."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF to Word conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Word Document");
    } catch (err) {
      console.error("PDF to Word Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const removeExcelFile = (index) => {
    setExcelFiles((prevFiles) =>
      prevFiles.filter((_, fileIndex) => fileIndex !== index)
    );
    clearResult();
  };

  const rotatePdf = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to rotate.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Rotating your PDF file...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);
      formData.append("rotation", String(rotationAngle));

      const response = await apiFetch(`${API_BASE}/rotate.php`, {
        method: "POST",
        headers: {
          },
          body: formData,
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PDF rotation failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Rotated PDF");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  // =====================================================
  // WORD TO PDF
  // =====================================================

  const convertWordToPdf = async () => {
    if (wordFiles.length !== 1) {
      setError("Please select exactly 1 Word document to convert.");
      return;
    }

    setProcessing(true);
    clearResult();
    setMessage("Converting your Word document to PDF. This may take a moment...");

    try {
      const formData = new FormData();
      formData.append("file", wordFiles[0]);

      const headers = {};

      const response = await apiFetch(`${API_BASE}/word_to_pdf.php`, {
        method: "POST",
        headers,
        body: formData,
      });

      const text = await response.text();

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(
          "Server returned an invalid response. Raw output: " +
            text.substring(0, 200) + "..."
        );
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Word to PDF conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download PDF Document");
    } catch (err) {
      console.error("Word to PDF Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const convertPowerPointToPdf = async () => {
    if (powerPointFiles.length !== 1) {
      setError("Please select exactly 1 PowerPoint (.pptx) file to convert.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Converting your PowerPoint file to PDF...");

    try {
      const formData = new FormData();
      formData.append("file", powerPointFiles[0]);

      const headers = {};

      const response = await apiFetch(`${API_BASE}/powerpoint_to_pdf.php`, {
        method: "POST",
        headers,
        body: formData,
      });
      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "PowerPoint to PDF conversion failed.");
      }

      setMessage(data.message);
      setDownloadUrl(data.download_url || "");
      setDownloadText(data.download_text || "Download PDF Document");
    } catch (err) {
      console.error("PowerPoint to PDF Error:", err);
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const convertExcelToPdf = async () => {
    if (excelFiles.length !== 1) {
      setError("Please select exactly 1 Excel document to convert.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Converting your Excel document to PDF...");

    try {
      const formData = new FormData();
      formData.append("file", excelFiles[0]);
      const response = await apiFetch(`${API_BASE}/excel_to_pdf.php`, { 
        method: "POST", 
        
        body: formData 
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Excel to PDF conversion failed.");
      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download PDF Document");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };

  const convertPdfToExcel = async () => {
    if (selectedFiles.length !== 1) {
      setError("Please select exactly 1 PDF file to convert.");
      return;
    }

    clearResult();
    setProcessing(true);
    setMessage("Converting your PDF file to Excel...");

    try {
      const formData = new FormData();
      formData.append("file", selectedFiles[0]);

      const headers = {};

      const response = await apiFetch(`${API_BASE}/pdf_to_excel.php`, {
        method: "POST",
        headers,
        body: formData,
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "PDF to Excel conversion failed.");
      setMessage(data.message);
      setDownloadUrl(data.download_url);
      setDownloadText(data.download_text || "Download Excel Workbook");
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to connect to the server.");
    } finally {
      setProcessing(false);
    }
  };


  // =====================================================
  // Render
  // =====================================================

  return (
    <div className="app">

      {/* =================================================
          HEADER
      ================================================= */}

      <header className="header">

        <div className="container header-content">

          <div className="logo">

            <div className="logo-icon">
              PDF
            </div>

            <span>
              OnlinePDFPlatform
            </span>

          </div>

          <nav className="navigation">
            <a href="#tools" onClick={() => setCurrentView("home")}>Tools</a>
            <a href="#features" onClick={() => setCurrentView("home")}>Features</a>
            <a href="#about" onClick={() => setCurrentView("home")}>About</a>
          </nav>

          <div className="header-actions">
            {user ? (
              <>
                <button type="button" className="signup-btn" onClick={() => setCurrentView('dashboard')}>
                  Dashboard
                </button>
                <button type="button" className="login-btn" onClick={handleLogout}>
                  Logout
                </button>
              </>
            ) : (
              <>
                <button type="button" className="login-btn" onClick={showLogin}>
                  Login
                </button>
                <button type="button" className="signup-btn" onClick={showRegister}>
                  Sign up
                </button>
              </>
            )}
          </div>

        </div>

      </header>


      {/* =================================================
          MAIN
      ================================================= */}

      <main>
        {currentView === 'login' && (
          <Login
            onLoginSuccess={handleLoginSuccess}
            onSwitchToRegister={showRegister}
            onForgotPassword={() => setCurrentView('forgot')}
            onNeedsVerification={showVerification}
          />
        )}
        {currentView === 'register' && (
          <Register key={authView.verifyEmail || 'new'} initialVerificationEmail={authView.verifyEmail} onSwitchToLogin={showLogin} />
        )}
        {currentView === 'forgot' && <ForgotPassword onSwitchToLogin={showLogin} />}
        {currentView === 'dashboard' && user && <Dashboard user={user} />}

        <div style={{ display: currentView === 'home' ? 'block' : 'none' }}>
        {/* =================================================
            HERO
        ================================================= */}

        <section className="hero-section">

          <div className="container hero-content">

            <div className="hero-text">

              <span className="badge">
                All-in-one PDF platform
              </span>

              <h1>
                Everything you need to
                <span>
              {" "}
                  work with PDF files.
                </span>
              </h1>

              <p>
                Merge, split, compress,
                convert, edit and manage
                your PDF documents quickly
                and securely.
              </p>

            </div>


            {/* =================================================
                UPLOAD BOX
            ================================================= */}

            <div
              id="upload"
              className={`upload-box ${
                dragging
                  ? "dragging"
                  : ""
              }`}

              onDragOver={(event) => {
                event.preventDefault();

                setDragging(true);
              }}

              onDragLeave={() => {
                setDragging(false);
              }}

              onDrop={handleDrop}
            >

              <div className="upload-icon" role="img" aria-label="Upload files">
                {"\u21E9"}
              </div>

              <h2>
                Drop your {activeTool === "sign" ? "PDF and signature" : activeTool === "image_to_pdf" ? "PDF and image" : activeTool === "jpg_to_pdf" || activeTool === "png_to_pdf" ? "image" : activeTool === "word_to_pdf" ? "Word document" : activeTool === "powerpoint_to_pdf" ? "PowerPoint file" : activeTool === "excel_to_pdf" ? "Excel document" : "PDF"} files here
              </h2>

              <p>
                or choose files from your device
              </p>


                {activeTool === "sign" ? (
                <>
                  <input
                    ref={signPdfInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    hidden
                    onChange={(event) => {
                      handleSignPdfFile(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <input
                    ref={signImageInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    hidden
                    onChange={(event) => {
                      handleSignatureFile(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="upload-button"
                    onClick={() => signPdfInputRef.current?.click()}
                  >
                    Choose PDF
                  </button>
                  <button
                    type="button"
                    className="upload-button"
                    onClick={() => signImageInputRef.current?.click()}
                  >
                    Choose Signature
                  </button>
                </>
              ) : activeTool === "image_to_pdf" ? (
                <>
                  <input
                    ref={imagePdfPdfInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    hidden
                    onChange={(event) => {
                      handleImagePdfPdfFile(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <input
                    ref={imagePdfImageInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    hidden
                    onChange={(event) => {
                      handleImageFile(event.target.files);
                      event.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className="upload-button"
                    onClick={() => imagePdfPdfInputRef.current?.click()}
                  >
                    Choose PDF
                  </button>
                  <button
                    type="button"
                    className="upload-button"
                    onClick={() => imagePdfImageInputRef.current?.click()}
                  >
                    Choose Image
                  </button>
                </>
              ) : (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={activeTool === "jpg_to_pdf" ? ".jpg,.jpeg,.png,image/jpeg,image/png" : activeTool === "png_to_pdf" ? ".png,image/png" : activeTool === "word_to_pdf" ? ".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" : activeTool === "powerpoint_to_pdf" ? ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" : activeTool === "excel_to_pdf" ? ".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : ".pdf,application/pdf"}
                    multiple={activeTool !== "powerpoint_to_pdf"}
                    hidden
                    onChange={handleFileChange}
                  />
                  <button
                    type="button"
                    className="upload-button"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose Files
                  </button>
                </>
              )}


              <small>
                {activeTool === "sign" ? "Choose one PDF and one JPG/JPEG/PNG signature" : activeTool === "image_to_pdf" ? "Choose one PDF and one JPG/JPEG/PNG image" : activeTool === "jpg_to_pdf" ? "JPG and PNG files supported" : activeTool === "png_to_pdf" ? "PNG files supported" : activeTool === "word_to_pdf" ? "Word documents (.doc, .docx) supported" : activeTool === "powerpoint_to_pdf" ? "One PowerPoint (.pptx) file supported" : activeTool === "excel_to_pdf" ? "Excel documents (.xls, .xlsx) supported" : "PDF files supported"}
              </small>

            </div>


            {/* =================================================
                MESSAGE
            ================================================= */}

            {message && (

              <div
                style={{
                  width:
                    "min(760px, 100%)",
                  marginTop: "20px",
                  padding:
                    "14px 18px",
                  borderRadius:
                    "10px",
                  background:
                    "#ecfdf3",
                  color:
                    "#15803d",
                  border:
                    "1px solid #bbf7d0",
                  textAlign:
                    "center",
                  fontWeight:
                    "600",
                }}
              >
                {message}
              </div>

            )}


            {/* =================================================
                ERROR
            ================================================= */}

            {error && (

              <div
                style={{
                  width:
                    "min(760px, 100%)",
                  marginTop: "20px",
                  padding:
                    "14px 18px",
                  borderRadius:
                    "10px",
                  background:
                    "#fff1f2",
                  color:
                    "#dc2626",
                  border:
                    "1px solid #fecdd3",
                  textAlign:
                    "center",
                  fontWeight:
                    "600",
                }}
              >
                {error}
              </div>

            )}


            {/* =================================================
                SELECTED FILES
            ================================================= */}

            {selectedFiles.length > 0 && activeTool !== "jpg_to_pdf" && activeTool !== "png_to_pdf" && activeTool !== "word_to_pdf" && activeTool !== "excel_to_pdf" && (

              <div className="selected-files">

                <div className="selected-header">

                  <h3>
                    Selected Files (
                    {selectedFiles.length}
                    )
                  </h3>

                  <button
                    type="button"
                    onClick={clearFiles}
                  >
                    Clear All
                  </button>

                </div>


                {selectedFiles.map(
                  (file, index) => (

                    <div
                      className="file-item"
                      key={`${file.name}-${index}`}
                    >

                      <div className="file-info">

                        <div className="file-icon">
                          PDF
                        </div>

                        <div>

                          <strong
                            title={file.name}
                          >
                            {file.name}
                          </strong>

                          <span>
                            {formatFileSize(
                              file.size
                            )}
                          </span>

                        </div>

                      </div>


                      <button
                        type="button"
                        className="remove-file"
                        onClick={() =>
                          removeFile(index)
                        }
                        title="Remove file"
                      >
                        {"\u00D7"}
                      </button>

                    </div>

                  )
                )}


                {/* =================================================
                    SPLIT CONTROLS
                ================================================= */}

                {activeTool === "split" &&
                  selectedFiles.length === 1 && (

                  <div
                    style={{
                      marginTop: "20px",
                      padding: "20px",
                      border:
                        "1px solid #e5e7eb",
                      borderRadius: "12px",
                      background:
                        "#f8fafc",
                    }}
                  >

                    <h3
                      style={{
                        marginTop: 0,
                        textAlign:
                          "center",
                      }}
                    >
                      SPLIT PDF
                    </h3>

                    <p
                      style={{
                        textAlign:
                          "center",
                        color:
                          "#64748b",
                        marginBottom:
                          "20px",
                      }}
                    >
                      Choose the page range
                      you want to extract.
                    </p>


                    <div
                      style={{
                        display: "flex",
                        gap: "15px",
                        justifyContent:
                          "center",
                        flexWrap:
                          "wrap",
                      }}
                    >

                      <div>

                        <label
                          style={{
                            display:
                              "block",
                            marginBottom:
                              "6px",
                            fontWeight:
                              "600",
                          }}
                        >
                          Start Page
                        </label>

                        <input
                          type="number"
                          min="1"
                          max={
                            totalPages ||
                            undefined
                          }
                          value={startPage}
                          onChange={(event) => {

                            const value =
                              Number(
                                event.target
                                  .value
                              );

                            setStartPage(
                              value
                            );

                            if (
                              endPage <
                              value
                            ) {
                              setEndPage(
                                value
                              );
                            }
                          }}

                          style={{
                            width:
                              "120px",
                            padding:
                              "10px",
                            border:
                              "1px solid #cbd5e1",
                            borderRadius:
                              "8px",
                            fontSize:
                              "16px",
                          }}
                        />

                      </div>


                      <div>

                        <label
                          style={{
                            display:
                              "block",
                            marginBottom:
                              "6px",
                            fontWeight:
                              "600",
                          }}
                        >
                          End Page
                        </label>

                        <input
                          type="number"
                          min={
                            startPage
                          }
                          max={
                            totalPages ||
                            undefined
                          }
                          value={endPage}
                          onChange={(event) =>
                            setEndPage(
                              Number(
                                event.target
                                  .value
                              )
                            )
                          }

                          style={{
                            width:
                              "120px",
                            padding:
                              "10px",
                            border:
                              "1px solid #cbd5e1",
                            borderRadius:
                              "8px",
                            fontSize:
                              "16px",
                          }}
                        />

                      </div>

                    </div>


                    {totalPages > 0 && (

                      <p
                        style={{
                          textAlign:
                            "center",
                          marginTop:
                            "15px",
                          color:
                            "#475569",
                        }}
                      >
                        Total pages:
                        {" "}
                        <strong>
                          {totalPages}
                        </strong>
                      </p>

                    )}


                    <div
                      style={{
                        marginTop:
                          "18px",
                        display:
                          "flex",
                        justifyContent:
                          "center",
                      }}
                    >

                      <button
                        type="button"
                        className="upload-button"
                        onClick={
                          splitPDF
                        }
                        disabled={
                          processing
                        }
                        style={{
                          opacity:
                            processing
                              ? 0.7
                              : 1,
                          cursor:
                            processing
                              ? "wait"
                              : "pointer",
                        }}
                      >
                        {processing
                          ? "Splitting..."
                          : "Split PDF"}
                      </button>

                    </div>

                  </div>

                )}

                {/* =================================================
                    DELETE PDF PAGES CONTROLS
                ================================================= */}

                {activeTool === "add_blank_pages" && selectedFiles.length === 1 && (
                  <div
                    style={{
                      marginTop: "20px",
                      padding: "20px",
                      border: "1px solid #e5e7eb",
                      borderRadius: "12px",
                      background: "#f8fafc",
                    }}
                  >
                    <h3 style={{ marginTop: 0, textAlign: "center" }}>
                      ADD BLANK PAGES
                    </h3>
                    <p style={{ textAlign: "center", color: "#64748b", marginBottom: "18px" }}>
                      Insert blank pages before, after, or at the end of your PDF.
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", justifyContent: "center" }}>
                      <label>
                        <span style={{ display: "block", marginBottom: "6px", fontWeight: 600 }}>Placement</span>
                        <select
                          value={blankPagePlacement}
                          onChange={(event) => setBlankPagePlacement(event.target.value)}
                          style={{ padding: "10px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "16px" }}
                        >
                          <option value="end">At the end</option>
                          <option value="before">Before a page</option>
                          <option value="after">After a page</option>
                        </select>
                      </label>

                      {blankPagePlacement !== "end" && (
                        <label>
                          <span style={{ display: "block", marginBottom: "6px", fontWeight: 600 }}>Page number</span>
                          <input
                            type="number"
                            min="1"
                            value={blankPagePosition}
                            onChange={(event) => setBlankPagePosition(Number(event.target.value))}
                            style={{ width: "120px", padding: "10px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "16px" }}
                          />
                        </label>
                      )}

                      <label>
                        <span style={{ display: "block", marginBottom: "6px", fontWeight: 600 }}>Blank pages</span>
                        <input
                          type="number"
                          min="1"
                          max="50"
                          value={blankPageCount}
                          onChange={(event) => setBlankPageCount(Number(event.target.value))}
                          style={{ width: "120px", padding: "10px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "16px" }}
                        />
                      </label>
                    </div>
                    <div style={{ marginTop: "18px", textAlign: "center" }}>
                      <button
                        type="button"
                        className="upload-button"
                        onClick={addBlankPages}
                        disabled={processing}
                      >
                        {processing ? "Adding..." : "Add Blank Pages"}
                      </button>
                    </div>
                  </div>
                )}

                {activeTool === "delete_pages" && selectedFiles.length === 1 && (
                  <div
                    style={{
                      marginTop: "20px",
                      padding: "20px",
                      border: "1px solid #e5e7eb",
                      borderRadius: "12px",
                      background: "#f8fafc",
                    }}
                  >
                    <h3 style={{ marginTop: 0, textAlign: "center" }}>
                      🗑️ DELETE PDF PAGES
                    </h3>
                    <p
                      style={{
                        textAlign: "center",
                        color: "#64748b",
                        marginBottom: "18px",
                      }}
                    >
                      Enter the page numbers you want to remove.
                      You can use numbers or ranges, for example: 2,4,7 or 2-4.
                    </p>

                    <div style={{ display: "flex", justifyContent: "center" }}>
                      <input
                        type="text"
                        value={pagesToDelete}
                        onChange={(event) => setPagesToDelete(event.target.value)}
                        placeholder="Example: 2,4,7 or 2-4"
                        aria-label="Pages to delete"
                        style={{
                          width: "min(420px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />
                    </div>

                    {totalPages > 0 && (
                      <p
                        style={{
                          textAlign: "center",
                          marginTop: "12px",
                          color: "#475569",
                        }}
                      >
                        Total pages: <strong>{totalPages}</strong>
                      </p>
                    )}

                    <div
                      style={{
                        marginTop: "18px",
                        display: "flex",
                        justifyContent: "center",
                      }}
                    >
                      <button
                        type="button"
                        className="upload-button"
                        onClick={deletePdfPages}
                        disabled={processing}
                      >
                        {processing ? "Deleting..." : "Delete Pages"}
                      </button>
                    </div>
                  </div>
                )}

                {activeTool === "pdf_to_powerpoint" && selectedFiles.length === 1 && (
                  <div
                    style={{
                      marginTop: "20px",
                      padding: "20px",
                      border: "1px solid #e5e7eb",
                      borderRadius: "12px",
                      background: "#f8fafc",
                      textAlign: "center",
                    }}
                  >
                    <h3 style={{ marginTop: 0 }}>PDF TO POWERPOINT</h3>
                    <p style={{ color: "#64748b", marginBottom: "18px" }}>
                      Each PDF page will become one PowerPoint slide.
                    </p>
                    <button
                      type="button"
                      className="upload-button"
                      onClick={pdfToPowerPoint}
                      disabled={processing}
                    >
                      {processing ? "Converting..." : "Convert to PowerPoint"}
                    </button>
                  </div>
                )}

                {activeTool === "remove_blank_pages" && selectedFiles.length === 1 && (
                  <div
                    style={{
                      marginTop: "20px",
                      padding: "20px",
                      border: "1px solid #e5e7eb",
                      borderRadius: "12px",
                      background: "#f8fafc",
                      textAlign: "center",
                    }}
                  >
                    <h3 style={{ marginTop: 0 }}>REMOVE BLANK PAGES</h3>
                    <p style={{ color: "#64748b", marginBottom: "18px" }}>
                      Only visually empty pages are removed. Pages containing visible text, images, marks, scans, or other visible content are kept.
                    </p>
                    <button
                      type="button"
                      className="upload-button"
                      onClick={removeBlankPages}
                      disabled={processing}
                    >
                      {processing ? "Removing..." : "Remove Blank Pages"}
                    </button>
                  </div>
                )}

                {activeTool === "pdf_search" && selectedFiles.length === 1 && (
                  <div
                    style={{
                      marginTop: "20px",
                      padding: "20px",
                      border: "1px solid #e5e7eb",
                      borderRadius: "12px",
                      background: "#f8fafc",
                    }}
                  >
                    <h3 style={{ marginTop: 0, textAlign: "center" }}>
                      PDF SEARCH & HIGHLIGHT
                    </h3>
                    <p style={{ textAlign: "center", color: "#64748b" }}>
                      Search results identify matching pages. Visual highlighting inside the PDF is not available in this version.
                    </p>
                    <label
                      htmlFor="pdf-search-term"
                      style={{ display: "block", marginBottom: "8px", fontWeight: 600 }}
                    >
                      Search term
                    </label>
                    <input
                      id="pdf-search-term"
                      type="text"
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="Enter a word or phrase"
                      aria-label="Enter a word or phrase"
                      maxLength={500}
                      style={{
                        width: "100%",
                        padding: "12px 14px",
                        border: "1px solid #cbd5e1",
                        borderRadius: "8px",
                        fontSize: "16px",
                        boxSizing: "border-box",
                      }}
                    />
                    <div style={{ marginTop: "18px", textAlign: "center" }}>
                      <button
                        type="button"
                        className="upload-button"
                        onClick={searchPdf}
                        disabled={processing}
                      >
                        {processing ? "Searching..." : "Search PDF"}
                      </button>
                    </div>

                    {searchResults && (
                      <div
                        style={{
                          marginTop: "20px",
                          padding: "16px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          background: "#ffffff",
                        }}
                      >
                        <p><strong>Search term:</strong> {searchResults.search_term}</p>
                        <p><strong>Total matches:</strong> {searchResults.total_matches}</p>
                        {searchResults.total_matches > 0 ? (
                          <>
                            <p><strong>Matching pages:</strong> {searchResults.pages.length}</p>
                            <p>
                              <strong>Match {currentSearchMatchIndex + 1} of {searchResults.pages.length}:</strong>{" "}
                              Page {searchResults.pages[currentSearchMatchIndex]}
                            </p>
                            <div
                              style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: "10px",
                                margin: "16px 0",
                              }}
                            >
                              <button
                                type="button"
                                className="upload-button"
                                onClick={() => setCurrentSearchMatchIndex((index) => Math.max(0, index - 1))}
                                disabled={currentSearchMatchIndex === 0}
                              >
                                Previous Match
                              </button>
                              <button
                                type="button"
                                className="upload-button"
                                onClick={() => setCurrentSearchMatchIndex((index) => Math.min(searchResults.pages.length - 1, index + 1))}
                                disabled={currentSearchMatchIndex === searchResults.pages.length - 1}
                              >
                                Next Match
                              </button>
                            </div>
                            <p><strong>Pages:</strong></p>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                              {searchResults.page_matches.map((pageMatch, index) => (
                                <button
                                  key={pageMatch.page}
                                  type="button"
                                  onClick={() => setCurrentSearchMatchIndex(index)}
                                  style={{
                                    padding: "8px 10px",
                                    border: "1px solid #94a3b8",
                                    borderRadius: "6px",
                                    background: index === currentSearchMatchIndex ? "#dbeafe" : "#ffffff",
                                    cursor: "pointer",
                                  }}
                                >
                                  Page {pageMatch.page} — {pageMatch.matches} {pageMatch.matches === 1 ? "match" : "matches"}
                                </button>
                              ))}
                            </div>
                            {searchPdfUrl && (
                              <div style={{ marginTop: "20px" }}>
                                <div style={{ marginBottom: "10px" }}>
                                  <a
                                    href={`${searchPdfUrl}#page=${searchResults.pages[currentSearchMatchIndex]}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="upload-button"
                                    style={{ display: "inline-block", textDecoration: "none" }}
                                  >
                                    Open PDF in New Tab
                                  </a>
                                </div>
                                <iframe
                                  key={searchResults.pages[currentSearchMatchIndex]}
                                  src={`${searchPdfUrl}#page=${searchResults.pages[currentSearchMatchIndex]}`}
                                  title={`PDF viewer - page ${searchResults.pages[currentSearchMatchIndex]}`}
                                  style={{ width: "100%", height: "650px", border: "1px solid #cbd5e1", borderRadius: "8px" }}
                                />
                              </div>
                            )}
                          </>
                        ) : (
                          <p>No matches were found in the extracted PDF text.</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* =================================================
                    ACTION BUTTONS
                ================================================= */}

                <div
                  style={{
                    marginTop: "20px",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "12px",
                    justifyContent:
                      "center",
                  }}
                >

                  {selectedFiles.length === 1 &&
                    activeTool === "watermark" && (

                    <>
                      <input
                        type="text"
                        value={watermarkText}
                        onChange={(event) =>
                          setWatermarkText(event.target.value)
                        }
                        placeholder="Enter watermark text"
                        aria-label="Watermark text"
                        style={{
                          width: "min(360px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />

                      <button
                        type="button"
                        className="upload-button"
                        onClick={watermarkPdf}
                        disabled={processing}
                        style={{ marginTop: "20px" }}
                      >
                        {processing
                          ? "Adding Watermark..."
                          : "Watermark PDF"}
                      </button>
                    </>
                  )}

                  {selectedFiles.length === 1 &&
                    activeTool === "protect" && (

                    <>
                      <input
                        type={showPassword ? "text" : "password"}
                        value={pdfPassword}
                        onChange={(event) =>
                          setPdfPassword(event.target.value)
                        }
                        placeholder="Enter password"
                        aria-label="PDF password"
                        style={{
                          width: "min(240px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />

                      <input
                        type={showPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(event) =>
                          setConfirmPassword(event.target.value)
                        }
                        placeholder="Confirm password"
                        aria-label="Confirm PDF password"
                        style={{
                          width: "min(240px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />

                      <button
                        type="button"
                        className="tool-button"
                        onClick={() => setShowPassword((visible) => !visible)}
                      >
                        {showPassword ? "Hide Password" : "Show Password"}
                      </button>

                      <button
                        type="button"
                        className="upload-button"
                        onClick={protectPdf}
                        disabled={processing}
                        style={{ marginTop: "20px" }}
                      >
                        {processing ? "Protecting..." : "Protect PDF"}
                      </button>
                    </>
                  )}

                  {selectedFiles.length === 1 &&
                    activeTool === "unlock" && (

                    <>
                      <input
                        type={showPassword ? "text" : "password"}
                        value={pdfPassword}
                        onChange={(event) =>
                          setPdfPassword(event.target.value)
                        }
                        placeholder="Enter PDF password"
                        aria-label="Existing PDF password"
                        style={{
                          width: "min(280px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />

                      <button
                        type="button"
                        className="tool-button"
                        onClick={() => setShowPassword((visible) => !visible)}
                      >
                        {showPassword ? "Hide Password" : "Show Password"}
                      </button>

                      <button
                        type="button"
                        className="upload-button"
                        onClick={unlockPdf}
                        disabled={processing}
                        style={{ marginTop: "20px" }}
                      >
                        {processing ? "Unlocking..." : "Unlock PDF"}
                      </button>
                    </>
                  )}

                  {selectedFiles.length === 1 &&
                    activeTool === "pdf_to_text" && (

                    <button
                      type="button"
                      className="upload-button"
                      onClick={pdfToText}
                      disabled={processing}
                      style={{ marginTop: "20px" }}
                    >
                      {processing ? "Converting..." : "Convert to Text"}
                    </button>
                  )}

                  {selectedFiles.length === 1 &&
                    activeTool === "page_numbers" && (

                    <>
                      <input
                        type="number"
                        min="1"
                        value={pageNumberStart}
                        onChange={(event) =>
                          setPageNumberStart(Number(event.target.value))
                        }
                        aria-label="Starting page number"
                        style={{
                          width: "140px",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />

                      <select
                        value={pageNumberPosition}
                        onChange={(event) =>
                          setPageNumberPosition(event.target.value)
                        }
                        aria-label="Page number position"
                        style={{
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      >
                        <option value="left">Bottom Left</option>
                        <option value="center">Bottom Center</option>
                        <option value="right">Bottom Right</option>
                      </select>

                      <button
                        type="button"
                        className="upload-button"
                        onClick={addPageNumbers}
                        disabled={processing}
                        style={{ marginTop: "20px" }}
                      >
                        {processing ? "Adding..." : "Add Page Numbers"}
                      </button>
                    </>
                  )}

                  {selectedFiles.length === 1 &&
                    activeTool === "organize" && (

                    <>
                      <label
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px",
                          width: "min(360px, 100%)",
                          textAlign: "left",
                        }}
                      >
                        <span>New Page Order</span>
                        <input
                          type="text"
                          value={pageOrder}
                          onChange={(event) =>
                            setPageOrder(event.target.value)
                          }
                          placeholder="Example: 3,1,4,2"
                          aria-label="New Page Order"
                          style={{
                            padding: "12px 14px",
                            border: "1px solid #cbd5e1",
                            borderRadius: "8px",
                            fontSize: "16px",
                          }}
                        />
                        <small>Example: 3,1,4,2</small>
                      </label>

                      <button
                        type="button"
                        className="upload-button"
                        onClick={organizePdf}
                        disabled={processing}
                        style={{ marginTop: "20px" }}
                      >
                        {processing ? "Organizing..." : "Organize PDF"}
                      </button>
                    </>
                  )}

                  {selectedFiles.length === 1 &&
                    activeTool === "resize" && (

                    <>
                      <select
                        value={resizeMode}
                        onChange={(event) =>
                          setResizeMode(event.target.value)
                        }
                        aria-label="Resize mode"
                        style={{
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      >
                        <option value="original">Original size</option>
                        <option value="reduce">Reduce File Size</option>
                        <option value="a4">A4</option>
                        <option value="letter">Letter</option>
                      </select>

                      <button
                        type="button"
                        className="upload-button"
                        onClick={resizePdf}
                        disabled={processing}
                        style={{ marginTop: "20px" }}
                      >
                        {processing ? "Resizing..." : "Resize PDF"}
                      </button>
                    </>
                  )}
                  {selectedFiles.length === 1 &&
                    activeTool === "metadata" && (

                    <>
                      <input
                        type="text"
                        value={metadataTitle}
                        onChange={(event) =>
                          setMetadataTitle(event.target.value)
                        }
                        placeholder="Title (optional)"
                        aria-label="PDF title"
                        style={{
                          width: "min(220px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />
                      <input
                        type="text"
                        value={metadataAuthor}
                        onChange={(event) =>
                          setMetadataAuthor(event.target.value)
                        }
                        placeholder="Author (optional)"
                        aria-label="PDF author"
                        style={{
                          width: "min(220px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />
                      <input
                        type="text"
                        value={metadataSubject}
                        onChange={(event) =>
                          setMetadataSubject(event.target.value)
                        }
                        placeholder="Subject (optional)"
                        aria-label="PDF subject"
                        style={{
                          width: "min(220px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />
                      <input
                        type="text"
                        value={metadataKeywords}
                        onChange={(event) =>
                          setMetadataKeywords(event.target.value)
                        }
                        placeholder="Keywords (optional)"
                        aria-label="PDF keywords"
                        style={{
                          width: "min(220px, 100%)",
                          padding: "12px 14px",
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          fontSize: "16px",
                        }}
                      />
                      <button
                        type="button"
                        className="upload-button"
                        onClick={editPdfMetadata}
                        disabled={processing}
                        style={{ marginTop: "20px" }}
                      >
                        {processing ? "Updating..." : "Edit Metadata"}
                      </button>
                    </>
                  )}

{/* MERGE BUTTON */}

{selectedFiles.length >= 2 &&
  activeTool === "merge" && (

  <button
    type="button"
    className="upload-button"
    onClick={mergePDFs}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Merging..."
      : "Merge PDF Files"}
  </button>

)}


{/* COMPRESS BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "compress" && (

  <button
    type="button"
    className="upload-button"
    onClick={compressPDF}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Compressing..."
      : "Compress PDF"}
  </button>

)}


{/* PDF TO JPG BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "pdf_to_jpg" && (

  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToJpg}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Converting..."
      : "Convert to JPG"}
  </button>

)}

{/* PDF TO PNG BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "pdf_to_png" && (

  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToPng}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Converting..."
      : "Convert to PNG"}
  </button>

)}


{/* PDF TO GRAYSCALE BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "pdf_to_grayscale" && (

  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToGrayscale}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Converting..."
      : "Convert to Grayscale"}
  </button>

)}

{/* PDF TO WORD BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "pdf_to_word" && (

  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToWord}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Converting..."
      : "Convert to Word"}
  </button>

)}

{selectedFiles.length === 1 && activeTool === "pdf_to_excel" && (
  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToExcel}
    disabled={processing}
    style={{ marginTop: "20px" }}
  >
    {processing ? "Converting..." : "Convert to Excel"}
  </button>
)}

{selectedFiles.length === 1 && activeTool === "rotate" && (
  <>
    <label className="rotation-control">
      <span>Rotation</span>
      <select
        value={rotationAngle}
        onChange={(event) => setRotationAngle(Number(event.target.value))}
      >
        <option value={90}>90° clockwise</option>
        <option value={180}>180°</option>
        <option value={270}>270°</option>
      </select>
    </label>
    <button
      type="button"
      className="upload-button"
      onClick={rotatePdf}
      disabled={processing}
      style={{ marginTop: "20px" }}
    >
      {processing ? "Rotating..." : "Rotate PDF"}
    </button>
  </>
)}

{selectedFiles.length === 1 &&
  signatureFile &&
  activeTool === "sign" && (
  <>
    <label className="rotation-control">
      <span>Page Number</span>
      <input
        type="number"
        min="1"
        value={signPageNumber}
        onChange={(event) => setSignPageNumber(Number(event.target.value))}
      />
    </label>

    <label className="rotation-control">
      <span>Position</span>
      <select
        value={signPosition}
        onChange={(event) => setSignPosition(event.target.value)}
      >
        <option value="top_left">Top Left</option>
        <option value="top_center">Top Center</option>
        <option value="top_right">Top Right</option>
        <option value="center">Center</option>
        <option value="bottom_left">Bottom Left</option>
        <option value="bottom_center">Bottom Center</option>
        <option value="bottom_right">Bottom Right</option>
      </select>
    </label>

    <label className="rotation-control">
      <span>Width (mm)</span>
      <input
        type="number"
        min="1"
        max="180"
        value={signatureWidth}
        onChange={(event) => setSignatureWidth(Number(event.target.value))}
      />
    </label>

    <button
      type="button"
      className="upload-button"
      onClick={signPdf}
      disabled={processing}
      style={{ marginTop: "20px" }}
    >
      {processing ? "Signing..." : "Sign PDF"}
    </button>
  </>
)}



                {/* =================================================
                    DOWNLOAD
                ================================================= */}

                {downloadUrl && (

                  <div
                    style={{
                      marginTop:
                        "18px",
                      textAlign:
                        "center",
                    }}
                  >

                    <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>

                  </div>

                )}
              </div>
              </div>
            )}
                {/* =================================================
                    ACTION BUTTONS
                ================================================= */}

                {activeTool === "legacy_actions" && (<div
                  style={{
                    marginTop: "20px",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "12px",
                    justifyContent:
                      "center",
                  }}
                >

{/* MERGE BUTTON */}

{selectedFiles.length >= 2 &&
  activeTool === "merge" && (

  <button
    type="button"
    className="upload-button"
    onClick={mergePDFs}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Merging..."
      : "Merge PDF Files"}
  </button>

)}


{/* COMPRESS BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "compress" && (

  <button
    type="button"
    className="upload-button"
    onClick={compressPDF}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Compressing..."
      : "Compress PDF"}
  </button>

)}


{/* PDF TO JPG BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "pdf_to_jpg" && (

  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToJpg}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Converting..."
      : "Convert to JPG"}
  </button>

)}

{/* PDF TO PNG BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "pdf_to_png" && (

  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToPng}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Converting..."
      : "Convert to PNG"}
  </button>

)}


{/* PDF TO WORD BUTTON */}

{selectedFiles.length === 1 &&
  activeTool === "pdf_to_word" && (

  <button
    type="button"
    className="upload-button"
    onClick={convertPdfToWord}
    disabled={processing}
    style={{
      marginTop: "20px",
    }}
  >
    {processing
      ? "Converting..."
      : "Convert to Word"}
  </button>

)}




                {/* =================================================
                    DOWNLOAD
                ================================================= */}

                {downloadUrl && (

                  <div
                    style={{
                      marginTop:
                        "18px",
                      textAlign:
                        "center",
                    }}
                  >

                    <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>

                  </div>

                )}

              </div>)}


            

              {imageFile && activeTool === "image_to_pdf" && (
                <div className="selected-files">
                  <div className="selected-header">
                    <h3>Selected Image</h3>
                    <button type="button" onClick={() => setImageFile(null)}>
                      Clear All
                    </button>
                  </div>

                  <div className="file-item">
                    <div className="file-info">
                      <div
                        className="file-icon"
                        style={{ background: "#3b82f6", color: "white" }}
                      >
                        IMG
                      </div>
                      <div>
                        <strong title={imageFile.name}>{imageFile.name}</strong>
                        <span>{formatFileSize(imageFile.size)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="remove-file"
                      onClick={() => setImageFile(null)}
                      title="Remove image"
                    >
                      {"\u00D7"}
                    </button>
                  </div>

                  {selectedFiles.length === 1 && (
                    <div className="conversion-action">
                      <button
                        type="button"
                        className="upload-button"
                        onClick={imageToPdf}
                        disabled={processing}
                      >
                        {processing ? "Converting..." : "Add Image to PDF"}
                      </button>
                    </div>
                  )}

                  {downloadUrl && (
                    <div style={{ marginTop: "18px", textAlign: "center" }}>
                      <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>
                    </div>
                  )}
                </div>
              )}

              {signatureFile && activeTool === "sign" && (
                <div className="selected-files">
                  <div className="selected-header">
                    <h3>Selected Signature</h3>
                    <button type="button" onClick={() => setSignatureFile(null)}>
                      Clear Signature
                    </button>
                  </div>

                  <div className="file-item">
                    <div className="file-info">
                      <div
                        className="file-icon"
                        style={{ background: "#7c3aed", color: "white" }}
                      >
                        SIG
                      </div>
                      <div>
                        <strong title={signatureFile.name}>{signatureFile.name}</strong>
                        <span>{formatFileSize(signatureFile.size)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="remove-file"
                      onClick={() => setSignatureFile(null)}
                      title="Remove signature"
                    >
                      {"\u00D7"}
                    </button>
                  </div>
                </div>
              )}

              {jpgFiles.length > 0 && activeTool === "jpg_to_pdf" && (
              <div className="selected-files">

                <div className="selected-header">

                  <h3>
                    Selected Images (
                    {jpgFiles.length}
                    )
                  </h3>

                  <button
                    type="button"
                    onClick={clearFiles}
                  >
                    Clear All
                  </button>

                </div>


                {jpgFiles.map(
                  (file, index) => (

                    <div
                      className="file-item"
                      key={`${file.name}-${index}`}
                    >

                      <div className="file-info">

                        <div className="file-icon" style={{ background: "#3b82f6", color: "white" }}>
                          IMG
                        </div>

                        <div>

                          <strong
                            title={file.name}
                          >
                            {file.name}
                          </strong>

                          <span>
                            {formatFileSize(
                              file.size
                            )}
                          </span>

                        </div>

                      </div>


                      <button
                        type="button"
                        className="remove-file"
                        onClick={() =>
                          removeJpgFile(index)
                        }
                        title="Remove image"
                      >
                        {"\u00D7"}
                      </button>

                    </div>

                  )
                )}

                <div
                  style={{
                    marginTop: "20px",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "12px",
                    justifyContent:
                      "center",
                  }}
                >
                  <button
                    type="button"
                    className="upload-button"
                    onClick={convertJpgToPdf}
                    disabled={processing}
                    style={{
                      marginTop: "20px",
                    }}
                  >
                    {processing
                      ? "Converting..."
                      : "Convert to PDF"}
                  </button>
                </div>


                {/* =================================================
                    DOWNLOAD
                ================================================= */}

                {downloadUrl && (

                  <div
                    style={{
                      marginTop:
                        "18px",
                      textAlign:
                        "center",
                    }}
                  >

                    <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>

                  </div>

                )}

              </div>
              )}


            {/* =================================================
                SELECTED PNG FILES
            ================================================= */}

            {pngFiles.length > 0 && activeTool === "png_to_pdf" && (

              <div className="selected-files">

                <div className="selected-header">

                  <h3>
                    Selected Images (
                    {pngFiles.length}
                    )
                  </h3>

                  <button
                    type="button"
                    onClick={clearFiles}
                  >
                    Clear All
                  </button>

                </div>


                {pngFiles.map(
                  (file, index) => (

                    <div
                      className="file-item"
                      key={`${file.name}-${index}`}
                    >

                      <div className="file-info">

                        <div className="file-icon" style={{ background: "#3b82f6", color: "white" }}>
                          PNG
                        </div>

                        <div>

                          <strong
                            title={file.name}
                          >
                            {file.name}
                          </strong>

                          <span>
                            {formatFileSize(
                              file.size
                            )}
                          </span>

                        </div>

                      </div>


                      <button
                        type="button"
                        className="remove-file"
                        onClick={() =>
                          removePngFile(index)
                        }
                        title="Remove image"
                      >
                        {"\u00D7"}
                      </button>

                    </div>

                  )
                )}

                <div
                  style={{
                    marginTop: "20px",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "12px",
                    justifyContent:
                      "center",
                  }}
                >
                  <button
                    type="button"
                    className="upload-button"
                    onClick={convertPngToPdf}
                    disabled={processing}
                    style={{
                      marginTop: "20px",
                    }}
                  >
                    {processing
                      ? "Converting..."
                      : "Convert to PDF"}
                  </button>
                </div>


                {/* =================================================
                    DOWNLOAD
                ================================================= */}

                {downloadUrl && (

                  <div
                    style={{
                      marginTop:
                        "18px",
                      textAlign:
                        "center",
                    }}
                  >

                    <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>

                  </div>

                )}

              </div>

            )}

            {/* =================================================
                SELECTED POWERPOINT FILE
            ================================================= */}

            {powerPointFiles.length === 1 && activeTool === "powerpoint_to_pdf" && (
              <div className="selected-files">
                <div className="selected-header">
                  <h3>Selected PowerPoint File</h3>
                  <button type="button" onClick={clearFiles}>Clear All</button>
                </div>

                {powerPointFiles.map((file, index) => (
                  <div className="file-item" key={`${file.name}-${index}`}>
                    <div className="file-info">
                      <div className="file-icon" style={{ background: "#dc2626", color: "white" }}>
                        PPT
                      </div>
                      <div>
                        <strong title={file.name}>{file.name}</strong>
                        <span>{formatFileSize(file.size)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="remove-file"
                      onClick={() => removePowerPointFile(index)}
                      title="Remove PowerPoint file"
                    >
                      {"\u00D7"}
                    </button>
                  </div>
                ))}

                <div style={{ marginTop: "20px", textAlign: "center" }}>
                  <p style={{ color: "#64748b" }}>
                    Your PowerPoint presentation will be converted to a PDF document.
                  </p>
                  <button
                    type="button"
                    className="upload-button"
                    onClick={convertPowerPointToPdf}
                    disabled={processing}
                  >
                    {processing ? "Converting..." : "Convert to PDF"}
                  </button>
                </div>

                {downloadUrl && (
                  <div style={{ marginTop: "18px", textAlign: "center" }}>
                    <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* =================================================
                SELECTED WORD FILES
            ================================================= */}

            {wordFiles.length > 0 && activeTool === "word_to_pdf" && (

              <div className="selected-files">

                <div className="selected-header">

                  <h3>
                    Selected Document (
                    {wordFiles.length}
                    )
                  </h3>

                  <button
                    type="button"
                    onClick={clearFiles}
                  >
                    Clear All
                  </button>

                </div>


                {wordFiles.map(
                  (file, index) => (

                    <div
                      className="file-item"
                      key={`${file.name}-${index}`}
                    >

                      <div className="file-info">

                        <div className="file-icon" style={{ background: "#2563eb", color: "white" }}>
                          DOC
                        </div>

                        <div>

                          <strong
                            title={file.name}
                          >
                            {file.name}
                          </strong>

                          <span>
                            {formatFileSize(
                              file.size
                            )}
                          </span>

                        </div>

                      </div>


                      <button
                        type="button"
                        className="remove-file"
                        onClick={() =>
                          removeWordFile(index)
                        }
                        title="Remove document"
                      >
                        {"\u00D7"}
                      </button>

                    </div>

                  )
                )}

                <div
                  style={{
                    marginTop: "20px",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "12px",
                    justifyContent:
                      "center",
                  }}
                >
                  <button
                    type="button"
                    className="upload-button"
                    onClick={convertWordToPdf}
                    disabled={processing}
                    style={{
                      marginTop: "20px",
                    }}
                  >
                    {processing
                      ? "Converting..."
                      : "Convert to PDF"}
                  </button>
                </div>


                {/* =================================================
                    DOWNLOAD
                ================================================= */}

                {downloadUrl && (

                  <div
                    style={{
                      marginTop:
                        "18px",
                      textAlign:
                        "center",
                    }}
                  >

                    <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>

                  </div>

                )}

              </div>

            )}

            {excelFiles.length > 0 && activeTool === "excel_to_pdf" && (
              <div className="selected-files">
                <div className="selected-header">
                  <h3>Selected Excel File ({excelFiles.length})</h3>
                  <button type="button" onClick={clearFiles}>Clear All</button>
                </div>

                {excelFiles.map((file, index) => (
                  <div className="file-item" key={`${file.name}-${index}`}>
                    <div className="file-info">
                      <div className="file-icon" style={{ background: "#16a34a", color: "white" }}>XLS</div>
                      <div>
                        <strong title={file.name}>{file.name}</strong>
                        <span>{formatFileSize(file.size)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="remove-file"
                      onClick={() => removeExcelFile(index)}
                      title="Remove Excel file"
                    >
                      {"\u00D7"}
                    </button>
                  </div>
                ))}

                <div className="conversion-action">
                  <button type="button" className="upload-button" onClick={convertExcelToPdf} disabled={processing}>
                    {processing ? "Converting..." : "Convert to PDF"}
                  </button>
                </div>

                {downloadUrl && (
                  <div
                    style={{
                      marginTop: "18px",
                      textAlign: "center",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSecureDownload(downloadUrl, 'document.pdf')}
                      className="upload-button"
                      style={{
                        display: "inline-block",
                        textDecoration: "none",
                      }}
                    >
                      {downloadText}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

        </section>


        {/* =================================================
            TOOLS
        ================================================= */}

        <section
          className="tools-section"
          id="tools"
        >

          <div className="container">

            <div className="section-heading">

              <span>
                PDF TOOLS
              </span>

              <h2>
                Powerful tools for every
                PDF task
              </h2>

              <p>
                Choose the tool you need
                and start working with
                your document.
              </p>
            </div>

            {/* =================================================
                MAIN TOOLS RENDER
            ================================================= */}

            <div className="pdf-actions">
              {activeTool === "edit_pdf" && selectedFiles.length === 1 && (
                <PdfEditor file={selectedFiles[0]} onCancel={clearFiles} />
              )}
              {activeTool === "edit-pdf-text" && selectedFiles.length === 1 && (
                <EditPdfText 
                  file={selectedFiles[0]} 
                  onBack={clearFiles} 
                  onComplete={(data) => {
                    setDownloadUrl(data.download_url);
                    setDownloadText(data.download_text);
                    setMessage(data.message);
                    setActiveTool(""); 
                  }} 
                />
              )}
            </div>

            <div className="tools-grid">

              {/* EDIT PDF */}
              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Edit PDF">
                  ✏️
                </div>
                <h3>Edit PDF</h3>
                <p>Add text, images, shapes and annotations to your PDF.</p>
                <button
                  className="tool-button"
                  onClick={() => {
                    setActiveTool("edit_pdf");
                    clearFiles();
                    document.getElementById("upload")?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Select tool
                </button>
              </div>

              {/* EDIT PDF TEXT */}
              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Edit PDF Text">
                  📝
                </div>
                <h3>Edit PDF Text</h3>
                <p>Modify existing text directly inside your PDF.</p>
                <button
                  className="tool-button"
                  onClick={() => {
                    setActiveTool("edit-pdf-text");
                    clearFiles();
                    document.getElementById("upload")?.scrollIntoView({ behavior: "smooth" });
                  }}
                >
                  Select tool
                </button>
              </div>

              {/* MERGE */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="Merge PDF">
                  {"\u21C4"}
                </div>
                <h3>
                  Merge PDF
                </h3>

                <p>
                  Combine multiple PDF
                  files into one document.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "merge"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>


              {/* SPLIT */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="Split PDF">
                  {"\u2702"}
                </div>

                <h3>
                  Split PDF
                </h3>

                <p>
                  Extract specific pages
                  from a PDF file.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "split"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>


              {/* COMPRESS */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="Compress PDF">
                  {"\u21E3"}
                </div>

                <h3>
                  Compress PDF
                </h3>

                <p>
                  Reduce PDF file size
                  while maintaining quality.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "compress"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>


              {/* PDF SEARCH & HIGHLIGHT */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="PDF Search and Highlight">
                  🔎
                </div>
                <h3>PDF Search & Highlight</h3>
                <p>
                  Search extracted PDF text and see the pages containing each match.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("pdf_search")}
                >
                  Open Tool
                </button>
              </div>


              {/* PDF TO POWERPOINT */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="PDF to PowerPoint">
                  PPT
                </div>
                <h3>PDF to PowerPoint</h3>
                <p>
                  Convert each PDF page into a PowerPoint slide.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("pdf_to_powerpoint")}
                >
                  Open Tool
                </button>
              </div>

              {/* POWERPOINT TO PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="PowerPoint to PDF">
                  PPT
                </div>
                <h3>PowerPoint to PDF</h3>
                <p>
                  Convert a PowerPoint presentation into a PDF document.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("powerpoint_to_pdf")}
                >
                  Open Tool
                </button>
              </div>

              {/* REMOVE BLANK PAGES */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Remove Blank Pages">
                  ⬜
                </div>
                <h3>Remove Blank Pages</h3>
                <p>
                  Automatically remove visually empty pages while keeping visible content.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("remove_blank_pages")}
                >
                  Open Tool
                </button>
              </div>


              {/* DELETE PDF PAGES */}

              {/* ADD BLANK PAGES */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Add Blank Pages">
                  ➕
                </div>
                <h3>Add Blank Pages</h3>
                <p>
                  Insert blank pages before, after, or at the end of a PDF.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("add_blank_pages")}
                >
                  Open Tool
                </button>
              </div>

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Delete PDF Pages">
                  🗑️
                </div>
                <h3>Delete PDF Pages</h3>
                <p>
                  Remove unwanted pages from your PDF document.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("delete_pages")}
                >
                  Open Tool
                </button>
              </div>

              {/* WATERMARK PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Watermark PDF">
                  WM
                </div>
                <h3>Watermark PDF</h3>
                <p>
                  Add text watermarking to every page of your PDF document.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("watermark")}
                >
                  Open Tool
                </button>
              </div>

              {/* PROTECT PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Protect PDF">
                  🔒
                </div>
                <h3>Protect PDF</h3>
                <p>
                  Add password protection to your PDF document.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("protect")}
                >
                  Open Tool
                </button>
              </div>

              {/* UNLOCK PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Unlock PDF">
                  🔓
                </div>
                <h3>Unlock PDF</h3>
                <p>
                  Remove password protection from your PDF document.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("unlock")}
                >
                  Open Tool
                </button>
              </div>

              {/* PDF TO TEXT */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="PDF to Text">
                  TXT
                </div>
                <h3>PDF to Text</h3>
                <p>
                  Extract selectable text from your PDF into a text file.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("pdf_to_text")}
                >
                  Open Tool
                </button>
              </div>

              {/* ADD PAGE NUMBERS */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Add Page Numbers">
                  #
                </div>
                <h3>Add Page Numbers</h3>
                <p>
                  Add sequential page numbers to every page of a PDF.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("page_numbers")}
                >
                  Open Tool
                </button>
              </div>

              {/* ORGANIZE PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Organize PDF">
                  ↕
                </div>
                <h3>Organize PDF</h3>
                <p>
                  Reorder the pages in your PDF document.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("organize")}
                >
                  Open Tool
                </button>
              </div>

              {/* RESIZE PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Resize PDF">
                  ↗
                </div>
                <h3>Resize PDF</h3>
                <p>
                  Fit your PDF pages to an original, A4, or Letter size.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("resize")}
                >
                  Open Tool
                </button>
              </div>


              {/* EDIT PDF METADATA */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Edit PDF Metadata">
                  META
                </div>
                <h3>Edit PDF Metadata</h3>
                <p>
                  Update the title, author, subject, and keywords of a PDF.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("metadata")}
                >
                  Open Tool
                </button>
              </div>

              {/* ADD IMAGE TO PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Add Image to PDF">
                  IMG
                </div>
                <h3>Add Image to PDF</h3>
                <p>
                  Place one JPG, JPEG, or PNG image on a new A4 PDF page.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("image_to_pdf")}
                >
                  Open Tool
                </button>
              </div>

              {/* SIGN PDF */}

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Sign PDF">
                  SIG
                </div>
                <h3>Sign PDF</h3>
                <p>
                  Add a visual signature image to a selected PDF page.
                </p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("sign")}
                >
                  Open Tool
                </button>
              </div>

              {/* JPG TO PDF */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="JPG to PDF">
                  {"\uD83D\uDDBC\uFE0F"}
                </div>

                <h3>
                  JPG to PDF
                </h3>

                <p>
                  Convert your JPG or PNG images
                  into a single PDF document.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "jpg_to_pdf"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>

              {/* PDF TO JPG */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="PDF to JPG">
                  {"\uD83D\uDCF7"}
                </div>

                <h3>
                  PDF to JPG
                </h3>

                <p>
                  Extract pages from your PDF
                  and save them as JPG images.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "pdf_to_jpg"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>

              {/* PDF TO PNG */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="PDF to PNG">
                  {"\uD83D\uDDBC\uFE0F"}
                </div>

                <h3>
                  PDF to PNG
                </h3>

                <p>
                  Extract pages from your PDF
                  and save them as PNG images.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "pdf_to_png"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>

              {/* PDF TO GRAYSCALE */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="Convert PDF to Grayscale">
                  {"\u25D0"}
                </div>

                <h3>
                  Convert PDF to Grayscale
                </h3>

                <p>
                  Convert color PDF pages into a grayscale PDF document.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "pdf_to_grayscale"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>

              {/* PDF TO WORD */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="PDF to Word">
                  {"W"}
                </div>

                <h3>
                  PDF to Word
                </h3>

                <p>
                  Convert your PDF document
                  into an editable Word file.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "pdf_to_word"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>

              {/* PNG TO PDF */}

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="PNG to PDF">
                  {"\uD83D\uDDBC\uFE0F"}
                </div>

                <h3>
                  PNG to PDF
                </h3>

                <p>
                  Convert your PNG images
                  into a single PDF document.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "png_to_pdf"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>

              <div className="tool-card">

                <div className="tool-icon" role="img" aria-label="Word to PDF">
                  {"W"}
                </div>

                <h3>
                  Word to PDF
                </h3>

                <p>
                  Convert your Word document
                  into a PDF file.
                </p>

                <button
                  type="button"
                  className="tool-button"
                  onClick={() =>
                    handleToolClick(
                      "word_to_pdf"
                    )
                  }
                >
                  Open Tool
                </button>

              </div>

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Rotate PDF">
                  {"\u21BB"}
                </div>
                <h3>Rotate PDF</h3>
                <p>Rotate every page in your PDF by 90°, 180°, or 270°.</p>
                <button
                  type="button"
                  className="tool-button"
                  onClick={() => handleToolClick("rotate")}
                >
                  Open Tool
                </button>
              </div>

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="Excel to PDF">XLS</div>
                <h3>Excel to PDF</h3>
                <p>Convert an Excel workbook into a polished PDF document.</p>
                <button type="button" className="tool-button" onClick={() => handleToolClick("excel_to_pdf")}>
                  Open Tool
                </button>
              </div>

              <div className="tool-card">
                <div className="tool-icon" role="img" aria-label="PDF to Excel">XLS</div>
                <h3>PDF to Excel</h3>
                <p>Extract tables from a PDF into an editable Excel workbook.</p>
                <button type="button" className="tool-button" onClick={() => handleToolClick("pdf_to_excel")}>
                  Open Tool
                </button>
              </div>
            </div>
          </div>
        </section>


        {/* =================================================
            FEATURES
        ================================================= */}

        <section
          className="features-section"
          id="features"
        >

          <div className="container">

            <div className="section-heading">

              <span>
                WHY ONLINEPDFPLATFORM?
              </span>

              <h2>
                Simple, fast and secure
              </h2>

            </div>
  

            <div className="features-grid">

              <div className="feature">

                <div className="feature-icon" role="img" aria-label="Fast processing">
                  {"\u26A1"}
                </div>

                <h3>
                  Fast Processing
                </h3>

                <p>
                  Process your PDF files
                  quickly.
                </p>

              </div>


              <div className="feature">

                <div className="feature-icon" role="img" aria-label="Secure files">
                  {"\uD83D\uDD12"}
                </div>

                <h3>
                  Secure Files
                </h3>

                <p>
                  Your files are handled
                  securely.
                </p>

              </div>


              <div className="feature">

                <div className="feature-icon" role="img" aria-label="Responsive design">
                  {"\uD83D\uDCF1"}
                </div>

                <h3>
                  Responsive Design
                </h3>

                <p>
                  Works on desktop,
                  tablet and mobile.
                </p>

              </div>


              <div className="feature">

                <div className="feature-icon" role="img" aria-label="Easy downloads">
                  {"\u2B07"}
                </div>

                <h3>
                  Easy Downloads
                </h3>

                <p>
                  Download your processed
                  documents easily.
                </p>

              </div>

            </div>

          </div>

        </section>


        {/* =================================================
            ABOUT
        ================================================= */}

        <section
          className="about-section"
          id="about"
        >

          <div className="container about-content">

            <div>

              <span>
                ONLINEPDFPLATFORM
              </span>

              <h2>
                Your complete PDF
                workspace.
              </h2>

            </div>

            <p>
              A full-stack platform
              designed to help users
              manage, convert, edit and
              process PDF documents.
            </p>

          </div>

        </section>

        </div>

      </main>


      {/* =================================================
          FOOTER
      ================================================= */}

      <footer className="footer">

        <div className="container footer-content">

          <div className="logo">

            <div className="logo-icon">
              PDF
            </div>

            <span>
              OnlinePDFPlatform
            </span>

          </div>

          <p>
            (c) 2026 OnlinePDFPlatform.
            All rights reserved.
          </p>

        </div>

      </footer>

    </div>
  );
}
export default App;
