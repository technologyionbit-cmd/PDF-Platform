/* Legacy editor (pre-Task 2) – behaviour unchanged; only styling/labels were updated. */
/* eslint-disable react-hooks/exhaustive-deps */
import { useState, useEffect, useRef } from "react";
import { API_BASE, apiFetch } from "../../config";
import { useI18n } from "../../i18n";
// pdf.js runs on the app's single shared worker (services/pdf.js, Task 4 Phase 3).
import { acquirePdf, loadPdfLib } from "../../services/pdf";


const EditPdfText = ({ file, onBack, onComplete }) => {
  const { t, te } = useI18n();
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pageNum, setPageNum] = useState(1);
  const [, setPageRendering] = useState(false);
  const [pageNumPending, setPageNumPending] = useState(null);
  const [textItems, setTextItems] = useState([]);
  const [scale] = useState(1.5);
  const [modifications, setModifications] = useState({});
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);
  const [isScanned, setIsScanned] = useState(false);
  
  const canvasRef = useRef(null);
  const renderTaskRef = useRef(null);
  const pdfHandleRef = useRef(null);
  const libRef = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    const handle = acquirePdf(file);
    pdfHandleRef.current = handle;
    let alive = true;
    Promise.all([handle.doc, loadPdfLib()])
      .then(([pdf, lib]) => {
        if (!alive) return;
        libRef.current = lib;
        setPdfDoc(pdf);
        setPageNum(1);
      })
      .catch((err) => {
        if (alive) setError(err.name === 'PasswordException' ? t('opt.encrypted') : t('editor.couldNotLoad'));
      });
    return () => {
      // Stop rendering first, then release the document (services/pdf.js destroys it).
      alive = false;
      renderTaskRef.current?.cancel();
      renderTaskRef.current = null;
      handle.release();
      if (pdfHandleRef.current === handle) pdfHandleRef.current = null;
    };
  }, [file]);

  const renderPage = async (num, pdf) => {
    setPageRendering(true);
    try {
      const page = await pdf.getPage(num);
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      // Many single-pixel reads below: keep the canvas in CPU memory (no GPU read-backs).
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      
      canvas.height = viewport.height;
      canvas.width = viewport.width;
      
      const renderContext = {
        canvasContext: ctx,
        viewport: viewport,
      };
      
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
      
      const task = page.render(renderContext);
      renderTaskRef.current = pdfHandleRef.current ? pdfHandleRef.current.track(task) : task;
      await renderTaskRef.current.promise;
      
      // Extract text
      const textContent = await page.getTextContent();
      
      if (textContent.items.length === 0) {
        setIsScanned(true);
        setTextItems([]);
      } else {
        setIsScanned(false);
        const items = textContent.items.map(item => {
          const tx = libRef.current.Util.transform(viewport.transform, item.transform);
          const fontHeight = Math.sqrt(tx[2] * tx[2] + tx[3] * tx[3]);
          const fontAscent = fontHeight;
          const px = tx[4];
          const py = tx[5] - fontAscent;
          
          let bg = { r: 255, g: 255, b: 255 };
          try {
             const bgData = ctx.getImageData(Math.max(0, px - 2), Math.max(0, py - 2), 1, 1).data;
             bg = { r: bgData[0], g: bgData[1], b: bgData[2] };
          } catch { /* sampling the background colour is best-effort */ }
          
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
      if (!response.ok) throw Object.assign(new Error(data.message || "Failed to edit PDF"), { data });
      
      onComplete(data);
    } catch (err) {
      setError(te(err));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="text-editor">
      <div className="editor-bar">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>{t('common.cancel')}</button>
        <div className="editor-bar-pages">
          <button type="button" className="btn btn-ghost btn-sm" disabled={pageNum <= 1} onClick={() => setPageNum(p => p - 1)} aria-label={t('editor.prevPage')}>‹ {t('common.previous')}</button>
          <span aria-live="polite">{t('pagination.pageOf', { page: pageNum, total: pdfDoc?.numPages || 1 })}</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={pdfDoc && pageNum >= pdfDoc.numPages} onClick={() => setPageNum(p => p + 1)} aria-label={t('editor.nextPage')}>{t('common.next')} ›</button>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={handleSave} disabled={processing || Object.keys(modifications).length === 0}>
          {processing ? t('editor.saving') : t('editor.saveChanges')}
        </button>
      </div>
      <p className="editor-help">{t('editor.help')}</p>

      {error && <div className="alert alert-error" role="alert"><div className="alert-body">{error}</div></div>}

      {isScanned && (
        <div className="alert alert-warning" role="status"><div className="alert-body">
          {t('editor.scanned')}
        </div></div>
      )}

      <div className="editor-stage">
        <div className="editor-page">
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
                aria-label={t('editor.textItem', { page: pageNum, text: item.str })}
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
                  e.target.style.border = '1px dashed #4A3AFF';
                  e.target.style.color = '#000';
                  e.target.style.background = 'white';
                }}
                onBlur={(e) => {
                  e.target.style.border = '1px solid transparent';
                  e.target.style.color = isModified ? 'black' : 'transparent';
                  e.target.style.background = isModified ? 'white' : 'transparent';
                }}
                title={t('editor.clickToEdit')}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default EditPdfText;
