import React, { useState, useEffect, useRef } from "react";
import { API_BASE, apiFetch } from "../config";
import * as pdfjsLib from "pdfjs-dist/build/pdf";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min?url";
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;


const EditPdfText = ({ file, onBack, onComplete }) => {
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pageNum, setPageNum] = useState(1);
  const [pageRendering, setPageRendering] = useState(false);
  const [pageNumPending, setPageNumPending] = useState(null);
  const [textItems, setTextItems] = useState([]);
  const [scale, setScale] = useState(1.5);
  const [modifications, setModifications] = useState({});
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);
  const [isScanned, setIsScanned] = useState(false);
  
  const canvasRef = useRef(null);
  const renderTaskRef = useRef(null);

  useEffect(() => {
    if (file) {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const typedarray = new Uint8Array(e.target.result);
          const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
          setPdfDoc(pdf);
          setPageNum(1);
        } catch (err) {
          setError(err.name === 'PasswordException' ? "This PDF is password protected." : "Could not load PDF.");
        }
      };
      reader.readAsArrayBuffer(file);
    }
  }, [file]);

  const renderPage = async (num, pdf) => {
    setPageRendering(true);
    try {
      const page = await pdf.getPage(num);
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      
      const renderContext = {
        canvasContext: ctx,
        viewport: viewport,
      };
      
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
      
      renderTaskRef.current = page.render(renderContext);
      await renderTaskRef.current.promise;
      
      // Extract text
      const textContent = await page.getTextContent();
      
      if (textContent.items.length === 0) {
        setIsScanned(true);
        setTextItems([]);
      } else {
        setIsScanned(false);
        const items = textContent.items.map(item => {
          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const fontHeight = Math.sqrt(tx[2] * tx[2] + tx[3] * tx[3]);
          const fontAscent = fontHeight;
          const px = tx[4];
          const py = tx[5] - fontAscent;
          
          let bg = { r: 255, g: 255, b: 255 };
          try {
             const bgData = ctx.getImageData(Math.max(0, px - 2), Math.max(0, py - 2), 1, 1).data;
             bg = { r: bgData[0], g: bgData[1], b: bgData[2] };
          } catch(e) {}
          
          let txtColor = { r: 0, g: 0, b: 0 };
          if (item.color && item.color.length >= 3) {
             txtColor = { r: item.color[0], g: item.color[1], b: item.color[2] };
          }

          return {
            str: item.str,
            dir: item.dir,
            width: item.width * scale,
            height: fontHeight,
            x: px,
            y: py,
            bg: bg,
            txtColor: txtColor,
            originalItem: item,
          };
        });
        // Filter out empty spaces
        setTextItems(items.filter(i => i.str.trim() !== ''));
      }
      
      setPageRendering(false);
      
      if (pageNumPending !== null) {
        renderPage(pageNumPending, pdf);
        setPageNumPending(null);
      }
    } catch (err) {
      if (err.name !== "RenderingCancelledException") {
        console.error("Render error", err);
        setPageRendering(false);
      }
    }
  };

  useEffect(() => {
    if (pdfDoc) {
      renderPage(pageNum, pdfDoc);
    }
  }, [pdfDoc, pageNum, scale]);

  const handleTextChange = (idx, newText) => {
    const item = textItems[idx];
    
    const originalWidth = item.width / scale;
    const originalHeight = item.height / scale;
    const originalX = item.x / scale;
    const originalY = item.y / scale;
    
    setModifications(prev => ({
      ...prev,
      [`${pageNum}-${idx}`]: {
        page: pageNum,
        x: originalX,
        y: originalY,
        width: originalWidth,
        height: originalHeight,
        fontSize: originalHeight,
        text: newText,
        bg: item.bg,
        txtColor: item.txtColor
      }
    }));
  };

  const handleSave = async () => {
    setProcessing(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      
      // Convert modifications object to array
      const modsArray = Object.values(modifications);
      formData.append("modifications", JSON.stringify(modsArray));
      
      const response = await apiFetch(`${API_BASE}/edit_pdf_text.php`, {
        method: "POST",
        
        body: formData
      });
      
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Failed to edit PDF");
      
      onComplete(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="tool-container">
      <div className="editor-toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', padding: '15px', background: '#f8fafc', borderRadius: '8px' }}>
        <button className="secondary-btn" onClick={onBack}>Cancel</button>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button className="secondary-btn" disabled={pageNum <= 1} onClick={() => setPageNum(p => p - 1)}>Prev</button>
          <span>Page {pageNum} of {pdfDoc?.numPages || 1}</span>
          <button className="secondary-btn" disabled={pdfDoc && pageNum >= pdfDoc.numPages} onClick={() => setPageNum(p => p + 1)}>Next</button>
        </div>
        <button className="primary-btn" onClick={handleSave} disabled={processing || Object.keys(modifications).length === 0}>
          {processing ? "Saving..." : "Save Changes"}
        </button>
      </div>
      
      {error && <div className="error-message" style={{ marginBottom: '20px' }}>{error}</div>}
      
      {isScanned && (
        <div className="warning-message" style={{ margin: '0 0 20px 0', padding: '15px', background: '#fff3cd', color: '#856404', borderRadius: '5px', border: '1px solid #ffeeba' }}>
          This PDF does not contain selectable text. Text editing is not available for scanned/image-only PDFs.
        </div>
      )}
      
      <div style={{ display: 'flex', justifyContent: 'center', overflow: 'auto', background: '#e2e8f0', padding: '20px', borderRadius: '8px' }}>
        <div style={{ position: 'relative', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}>
          <canvas ref={canvasRef} style={{ display: 'block', background: 'white' }} />
          
          {!isScanned && textItems.map((item, idx) => {
            const modKey = `${pageNum}-${idx}`;
            const isModified = !!modifications[modKey];
            const currentText = isModified ? modifications[modKey].text : item.str;
            
            return (
              <input
                key={idx}
                type="text"
                value={currentText}
                onChange={(e) => handleTextChange(idx, e.target.value)}
                style={{
                  position: 'absolute',
                  left: `${item.x}px`,
                  top: `${item.y}px`,
                  width: `${Math.max(item.width, 20)}px`,
                  height: `${item.height}px`,
                  fontSize: `${item.height * 0.8}px`,
                  background: isModified ? 'white' : 'transparent',
                  border: '1px solid transparent',
                  outline: 'none',
                  color: isModified ? 'black' : 'transparent',
                  caretColor: 'black',
                  cursor: 'text',
                  padding: 0,
                  margin: 0,
                  lineHeight: 1,
                  fontFamily: 'sans-serif',
                  zIndex: 10
                }}
                onFocus={(e) => {
                  e.target.style.border = '1px dashed #3b82f6';
                  e.target.style.color = '#000';
                  e.target.style.background = 'white';
                }}
                onBlur={(e) => {
                  e.target.style.border = '1px solid transparent';
                  e.target.style.color = isModified ? 'black' : 'transparent';
                  e.target.style.background = isModified ? 'white' : 'transparent';
                }}
                title="Click to edit text"
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default EditPdfText;
