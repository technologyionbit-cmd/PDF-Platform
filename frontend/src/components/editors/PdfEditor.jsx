/* Legacy editor (pre-Task 2) – behaviour unchanged; export uses rasterized overlays. */
/* eslint-disable react-hooks/exhaustive-deps, react-hooks/immutability */
import { useState, useEffect, useRef } from "react";
import { API_BASE, apiFetch } from "../../config";
import { useI18n } from "../../i18n";
import { acquirePdf } from "../../services/pdf";
import * as fabric from "fabric";
import { PDFDocument, rgb } from "pdf-lib";

// pdf.js runs on the app's single shared worker (services/pdf.js, Task 4 Phase 3).

const PdfEditor = ({ file, onCancel }) => {
  const { t, te } = useI18n();

  const [pdfDoc, setPdfDoc] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale] = useState(1.5);

  const [activeMode, setActiveMode] = useState("select");
  const [textColor, setTextColor] = useState("#000000");
  const [fontSize, setFontSize] = useState(24);
  const [strokeColor, setStrokeColor] = useState("#ff0000");
  const [strokeWidth, setStrokeWidth] = useState(3);

  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState("");

  const downloadUrlRef = useRef("");

  const activeModeRef = useRef(activeMode);
  const textColorRef = useRef(textColor);
  const fontSizeRef = useRef(fontSize);
  const strokeColorRef = useRef(strokeColor);
  const strokeWidthRef = useRef(strokeWidth);

  useEffect(() => {
    activeModeRef.current = activeMode;
    textColorRef.current = textColor;
    fontSizeRef.current = fontSize;
    strokeColorRef.current = strokeColor;
    strokeWidthRef.current = strokeWidth;
  }, [activeMode, textColor, fontSize, strokeColor, strokeWidth]);

  const canvasRef = useRef(null);
  const pdfCanvasRef = useRef(null);
  const fabricCanvasRef = useRef(null);
  const renderTaskRef = useRef(null);

  const pageDataRef = useRef({});
  const pdfHandleRef = useRef(null);

  useEffect(() => {
    if (file) {
      loadPdf(file);
    }

    return () => {
      cleanup();
    };
  }, [file]);

  const cleanup = () => {
    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    }

    if (pdfHandleRef.current) {
      pdfHandleRef.current.release();
      pdfHandleRef.current = null;
    }

    if (fabricCanvasRef.current) {
      fabricCanvasRef.current.dispose();
      fabricCanvasRef.current = null;
    }

    if (downloadUrlRef.current) {
      URL.revokeObjectURL(downloadUrlRef.current);
      downloadUrlRef.current = "";
    }
  };

  const loadPdf = async (file) => {
    try {
      setProcessing(true);
      setError("");
      setLoadFailed(false);
      setPdfDoc(null);
      setTotalPages(0);
      setMessage(t("editor.loading"));

      const handle = acquirePdf(file);
      pdfHandleRef.current = handle;

      const pdf = await handle.doc;

      if (pdfHandleRef.current !== handle) return;

      setPdfDoc(pdf);
      setTotalPages(pdf.numPages);
      setCurrentPage(1);

      await renderPage(pdf, 1);

      setProcessing(false);
      setMessage("");
    } catch (err) {
      console.error("PDF Load Error:", err);

      setLoadFailed(true);
      setPdfDoc(null);
      setTotalPages(0);
      setCurrentPage(1);
      setMessage("");

      const isInvalidPdf =
        err?.name === "InvalidPDFException" ||
        /invalid pdf structure|corrupt|malformed/i.test(
          err?.message || ""
        );

      if (isInvalidPdf) {
        setError(t("editor.invalidPdf"));
      } else {
        setError(
          t("editor.loadFailed", {
            error: err.message || err.name
          })
        );
      }

      setProcessing(false);
    }
  };

  const renderPage = async (pdf, pageNum) => {
    try {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const pdfCanvas = pdfCanvasRef.current;
      const context = pdfCanvas.getContext("2d");

      pdfCanvas.width = viewport.width;
      pdfCanvas.height = viewport.height;

      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }

      const renderContext = {
        canvasContext: context,
        viewport
      };

      const task = page.render(renderContext);

      renderTaskRef.current = pdfHandleRef.current
        ? pdfHandleRef.current.track(task)
        : task;

      await renderTaskRef.current.promise;
      renderTaskRef.current = null;

      initFabricCanvas(viewport.width, viewport.height, pageNum);
    } catch (err) {
      if (err.name === "RenderingCancelledException") {
        return;
      }

      console.error(err);
      setLoadFailed(true);
      setError(t("editor.renderFailed"));
    }
  };

  const initFabricCanvas = (width, height, pageNum) => {
    let canvas = fabricCanvasRef.current;

    if (canvas) {
      canvas.clear();
      canvas.setDimensions({ width, height });
    } else {
      canvas = new fabric.Canvas(canvasRef.current, {
        width,
        height,
        selection: true
      });

      fabricCanvasRef.current = canvas;

      canvas.on("mouse:down", handleMouseDown);

      const handleKeyDown = (e) => {
        if (
          e.key === "Delete" ||
          e.key === "Backspace"
        ) {
          if (
            e.target.tagName !== "INPUT" &&
            e.target.tagName !== "TEXTAREA"
          ) {
            deleteSelected();
          }
        }
      };

      window.addEventListener("keydown", handleKeyDown);

      canvas.on("dispose", () => {
        window.removeEventListener("keydown", handleKeyDown);
      });
    }

    if (pageDataRef.current[pageNum]) {
      canvas
        .loadFromJSON(pageDataRef.current[pageNum])
        .then(() => {
          canvas.renderAll();
          updateDrawingMode(
            canvas,
            activeModeRef.current,
            pageNum
          );
        })
        .catch((err) => {
          console.error("Failed to load canvas state:", err);

          updateDrawingMode(
            canvas,
            activeModeRef.current,
            pageNum
          );
        });
    } else {
      updateDrawingMode(
        canvas,
        activeModeRef.current,
        pageNum
      );
    }
  };

  const updateDrawingMode = (canvas, mode) => {
    if (!canvas) return;

    canvas.isDrawingMode = mode === "draw";

    if (canvas.isDrawingMode) {
      if (!canvas.freeDrawingBrush) {
        canvas.freeDrawingBrush = new fabric.PencilBrush(canvas);
      }

      canvas.freeDrawingBrush.color = strokeColorRef.current;
      canvas.freeDrawingBrush.width = strokeWidthRef.current;
    }

    if (mode === "select") {
      canvas.selection = true;
      canvas.defaultCursor = "default";

      canvas.getObjects().forEach((obj) => {
        obj.set("selectable", true);
        obj.set("evented", true);
      });
    } else if (mode === "text") {
      canvas.selection = false;
      canvas.defaultCursor = "text";

      canvas.getObjects().forEach((obj) => {
        obj.set("selectable", false);
        obj.set("evented", false);
      });
    } else {
      canvas.selection = false;

      if (mode !== "draw") {
        canvas.defaultCursor = "crosshair";
      }

      canvas.getObjects().forEach((obj) => {
        obj.set("selectable", false);
        obj.set("evented", false);
      });
    }

    canvas.requestRenderAll();
  };

  useEffect(() => {
    updateDrawingMode(
      fabricCanvasRef.current,
      activeMode,
      currentPage
    );
  }, [activeMode, strokeColor, strokeWidth, currentPage]);

  useEffect(() => {
    if (fabricCanvasRef.current) {
      const activeObj =
        fabricCanvasRef.current.getActiveObject();

      if (activeObj) {
        const objType = String(
          activeObj.type || ""
        ).toLowerCase();

        if (objType.includes("text")) {
          activeObj.set({
            fill: textColor,
            fontSize
          });
        } else if (
          objType !== "image" &&
          objType !== "fabricimage"
        ) {
          activeObj.set({
            stroke: strokeColor,
            strokeWidth
          });
        }

        fabricCanvasRef.current.renderAll();
      }
    }
  }, [textColor, fontSize, strokeColor, strokeWidth]);

  const handleMouseDown = (opt) => {
    if (!fabricCanvasRef.current) return;

    let pt = { x: 100, y: 100 };

    if (opt.scenePoint) {
      pt = opt.scenePoint;
    } else if (opt.pointer) {
      pt = opt.pointer;
    } else if (fabricCanvasRef.current.getPointer) {
      pt = fabricCanvasRef.current.getPointer(opt.e);
    } else if (fabricCanvasRef.current.getScenePoint) {
      pt = fabricCanvasRef.current.getScenePoint(opt.e);
    } else if (
      opt.e &&
      opt.e.offsetX !== undefined
    ) {
      pt = {
        x: opt.e.offsetX,
        y: opt.e.offsetY
      };
    }

    const { x, y } = pt;

    const currentMode = activeModeRef.current;
    const currentTextColor = textColorRef.current;
    const currentFontSize = fontSizeRef.current;
    const currentStrokeColor = strokeColorRef.current;
    const currentStrokeWidth = strokeWidthRef.current;

    if (currentMode === "text") {
      const text = new fabric.IText("Text", {
        left: x,
        top: y,
        fill: currentTextColor,
        fontSize: currentFontSize,
        fontFamily: "Arial",
        selectable: true,
        evented: true
      });

      fabricCanvasRef.current.add(text);
      fabricCanvasRef.current.setActiveObject(text);
      fabricCanvasRef.current.requestRenderAll();

      text.enterEditing();
      text.selectAll();

      setActiveMode("select");
    } else if (currentMode === "rect") {
      const rect = new fabric.Rect({
        left: x,
        top: y,
        width: 100,
        height: 100,
        fill: "transparent",
        stroke: currentStrokeColor,
        strokeWidth: currentStrokeWidth,
        selectable: true,
        evented: true
      });

      fabricCanvasRef.current.add(rect);
      fabricCanvasRef.current.setActiveObject(rect);
      fabricCanvasRef.current.requestRenderAll();

      setActiveMode("select");
    } else if (currentMode === "ellipse") {
      const ellipse = new fabric.Ellipse({
        left: x,
        top: y,
        rx: 50,
        ry: 30,
        fill: "transparent",
        stroke: currentStrokeColor,
        strokeWidth: currentStrokeWidth,
        selectable: true,
        evented: true
      });

      fabricCanvasRef.current.add(ellipse);
      fabricCanvasRef.current.setActiveObject(ellipse);
      fabricCanvasRef.current.requestRenderAll();

      setActiveMode("select");
    } else if (currentMode === "line") {
      const line = new fabric.Line(
        [x, y, x + 100, y + 100],
        {
          stroke: currentStrokeColor,
          strokeWidth: currentStrokeWidth,
          selectable: true,
          evented: true
        }
      );

      fabricCanvasRef.current.add(line);
      fabricCanvasRef.current.setActiveObject(line);
      fabricCanvasRef.current.requestRenderAll();

      setActiveMode("select");
    }
  };

  const handleImageUpload = (e) => {
    if (e.target.files && e.target.files[0]) {
      const reader = new FileReader();

      reader.onload = (f) => {
        const data = f.target.result;

        if (fabric.FabricImage) {
          fabric.FabricImage.fromURL(data).then((img) => {
            img.scaleToWidth(200);
            fabricCanvasRef.current.add(img);
            fabricCanvasRef.current.centerObject(img);
            fabricCanvasRef.current.setActiveObject(img);
            fabricCanvasRef.current.renderAll();
            setActiveMode("select");
          });
        } else {
          fabric.Image.fromURL(data, (img) => {
            img.scaleToWidth(200);
            fabricCanvasRef.current.add(img);
            fabricCanvasRef.current.centerObject(img);
            fabricCanvasRef.current.setActiveObject(img);
            fabricCanvasRef.current.renderAll();
            setActiveMode("select");
          });
        }
      };

      reader.readAsDataURL(e.target.files[0]);
    }
  };

  const deleteSelected = () => {
    if (!fabricCanvasRef.current) return;

    const activeObjects =
      fabricCanvasRef.current.getActiveObjects();

    if (activeObjects.length) {
      fabricCanvasRef.current.discardActiveObject();

      activeObjects.forEach((object) => {
        fabricCanvasRef.current.remove(object);
      });

      fabricCanvasRef.current.requestRenderAll();
    }
  };

  const changePage = async (delta) => {
    const newPage = currentPage + delta;

    if (newPage > 0 && newPage <= totalPages) {
      if (fabricCanvasRef.current) {
        pageDataRef.current[currentPage] =
          fabricCanvasRef.current.toJSON([
            "isEditedText",
            "originalTextBounds",
            "coverColor",
            "isTextOverlay",
            "isEditCover",
            "pdfItem"
          ]);
      }

      setCurrentPage(newPage);
      await renderPage(pdfDoc, newPage);
    }
  };

  
  const hexToRgb = (hex) => {
    const result =
      /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(
        hex || ""
      );

    return result
      ? {
          r: parseInt(result[1], 16) / 255,
          g: parseInt(result[2], 16) / 255,
          b: parseInt(result[3], 16) / 255
        }
      : { r: 0, g: 0, b: 0 };
  };

  const exportPdf = async () => {
    if (!pdfDoc || totalPages <= 0 || loadFailed) return;
    try {
      setProcessing(true);
      setError("");
      setMessage(t("editor.exporting"));

      // Save current page before exporting.
      if (fabricCanvasRef.current) {
        pageDataRef.current[currentPage] =
          fabricCanvasRef.current.toJSON([
            "isEditedText",
            "originalTextBounds",
            "coverColor",
            "isTextOverlay",
            "isEditCover",
            "pdfItem"
          ]);
      }

      const pdfBytes = await file.arrayBuffer();
      const pdfLibDoc = await PDFDocument.load(pdfBytes);
      const pages = pdfLibDoc.getPages();

      for (let i = 0; i < pages.length; i++) {
        const pageNum = i + 1;
        const pageData = pageDataRef.current[pageNum];

        if (
          !pageData ||
          !Array.isArray(pageData.objects) ||
          pageData.objects.length === 0
        ) {
          continue;
        }

        const page = pages[i];
        const { width: pdfWidth, height: pdfHeight } =
          page.getSize();

        const pdfJsPage = await pdfDoc.getPage(pageNum);
        const viewport = pdfJsPage.getViewport({ scale });

        // Separate objects that must be rasterized from objects
        // that can safely be drawn as native PDF shapes.
        const isTextObject = (obj) => {
          const type = String(obj.type || "").toLowerCase();

          return (
            type === "i-text" ||
            type === "text" ||
            type === "itext" ||
            type === "textbox"
          );
        };

        const rasterObjects = pageData.objects
  .filter((obj) => {
    const type = String(obj.type || "").toLowerCase();

    return (
      type === "path" ||
      isTextObject(obj) ||
      obj.isTextOverlay ||
      obj.isEditCover ||
      type === "image" ||
      type === "fabricimage"
    );
  })
  .flatMap((obj) => {
    if (!obj.isEditedText || !obj.originalTextBounds) {
      return [obj];
    }

    const bounds = obj.originalTextBounds;

    const coverObject = {
      type: "rect",
      version: pageData.version || "7.0.0",
      left: bounds.left,
      top: bounds.top,
      width: bounds.width,
      height: bounds.height,
      originX: "left",
      originY: "top",
      scaleX: 1,
      scaleY: 1,
      fill: obj.coverColor || "#ffffff",
      stroke: null,
      selectable: false,
      evented: false
    };

    return [coverObject, obj];
  });

        const vectorObjects = pageData.objects.filter((obj) => {
          const type = String(obj.type || "").toLowerCase();

          return (
            !isTextObject(obj) &&
            type !== "path" &&
            type !== "image" &&
            type !== "fabricimage" &&
            !obj.isTextOverlay &&
            !obj.isEditCover
          );
        });

        const fabricToPdfScale =
          pdfWidth / viewport.width;

        // Draw native vector shapes.
        for (const obj of vectorObjects) {
          const type = String(obj.type || "").toLowerCase();

          const scaleX = obj.scaleX ?? 1;
          const scaleY = obj.scaleY ?? 1;
          const objectWidth = (obj.width || 0) * scaleX;
          const objectHeight = (obj.height || 0) * scaleY;

          let actualLeft = obj.left || 0;
          let actualTop = obj.top || 0;

          if (obj.originX === "center") {
            actualLeft -= objectWidth / 2;
          } else if (obj.originX === "right") {
            actualLeft -= objectWidth;
          }

          if (obj.originY === "center") {
            actualTop -= objectHeight / 2;
          } else if (obj.originY === "bottom") {
            actualTop -= objectHeight;
          }

          const x = actualLeft * fabricToPdfScale;
          const y =
            pdfHeight -
            actualTop * fabricToPdfScale -
            objectHeight * fabricToPdfScale;

          const stroke = obj.stroke
            ? hexToRgb(obj.stroke)
            : null;

          const fill =
            obj.fill && obj.fill !== "transparent"
              ? hexToRgb(obj.fill)
              : null;

          if (type === "rect") {
            page.drawRectangle({
              x,
              y,
              width: objectWidth * fabricToPdfScale,
              height: objectHeight * fabricToPdfScale,
              borderColor: stroke
                ? rgb(stroke.r, stroke.g, stroke.b)
                : undefined,
              borderWidth:
                (obj.strokeWidth || 0) * fabricToPdfScale,
              color: fill
                ? rgb(fill.r, fill.g, fill.b)
                : undefined
            });
          } else if (type === "ellipse" || type === "circle") {
            const rx =
              (obj.rx || obj.radius || 0) *
              scaleX *
              fabricToPdfScale;

            const ry =
              (obj.ry || obj.radius || 0) *
              scaleY *
              fabricToPdfScale;

            page.drawEllipse({
              x: x + rx,
              y: y + ry,
              xScale: rx,
              yScale: ry,
              borderColor: stroke
                ? rgb(stroke.r, stroke.g, stroke.b)
                : undefined,
              borderWidth:
                (obj.strokeWidth || 0) * fabricToPdfScale,
              color: fill
                ? rgb(fill.r, fill.g, fill.b)
                : undefined
            });
          } else if (type === "line") {
            const width = objectWidth * fabricToPdfScale;
            const height = objectHeight * fabricToPdfScale;

            let startX;
            let startY;
            let endX;
            let endY;

            if (obj.x1 <= obj.x2 && obj.y1 <= obj.y2) {
              startX = x;
              startY = y + height;
              endX = x + width;
              endY = y;
            } else if (obj.x1 > obj.x2 && obj.y1 <= obj.y2) {
              startX = x + width;
              startY = y + height;
              endX = x;
              endY = y;
            } else if (obj.x1 <= obj.x2 && obj.y1 > obj.y2) {
              startX = x;
              startY = y;
              endX = x + width;
              endY = y + height;
            } else {
              startX = x + width;
              startY = y;
              endX = x;
              endY = y + height;
            }

            page.drawLine({
              start: { x: startX, y: startY },
              end: { x: endX, y: endY },
              thickness:
                (obj.strokeWidth || 1) * fabricToPdfScale,
              color: stroke
                ? rgb(stroke.r, stroke.g, stroke.b)
                : rgb(0, 0, 0)
            });
          }
        }

        // Rasterize text, paths, images and edit covers together.
        // This preserves browser text shaping, Arabic RTL and Unicode.
        if (rasterObjects.length > 0) {
          const tempCanvasEl = document.createElement("canvas");

          tempCanvasEl.width = Math.ceil(viewport.width);
          tempCanvasEl.height = Math.ceil(viewport.height);

          const tempCanvas = new fabric.StaticCanvas(
            tempCanvasEl,
            {
              width: viewport.width,
              height: viewport.height,
              backgroundColor: "transparent",
              renderOnAddRemove: false
            }
          );

          try {
            await tempCanvas.loadFromJSON({
              version: pageData.version || "7.0.0",
              objects: rasterObjects
            });

            tempCanvas.renderAll();

            const pngDataUrl = tempCanvas.toDataURL({
              format: "png",
              multiplier: 1
            });

            const pngImage = await pdfLibDoc.embedPng(pngDataUrl);

            page.drawImage(pngImage, {
              x: 0,
              y: 0,
              width: pdfWidth,
              height: pdfHeight
            });
          } finally {
            tempCanvas.dispose();
          }
        }
      }

      const finalPdfBytes = await pdfLibDoc.save();

      const blob = new Blob([finalPdfBytes], {
        type: "application/pdf"
      });

      const url = URL.createObjectURL(blob);

      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
      }

      downloadUrlRef.current = url;
      setDownloadUrl(url);
      setMessage(t("editor.exportedSyncing"));

      // Sync with backend.
      const formData = new FormData();

      formData.append(
        "file",
        blob,
        "edited_document.pdf"
      );

      try {
        const response = await apiFetch(
          `${API_BASE}/save_edited_pdf.php`,
          {
            method: "POST",
            headers: {},
            body: formData
          }
        );

        const data = await response.json();

        if (response.status === 401) {
          setMessage(t("editor.exportedLogin"));
        } else if (data.success) {
          setMessage(t("editor.saved"));
        } else {
          setError(
            t("editor.saveFailed", {
              error: te(data)
            })
          );
        }
      } catch (uploadErr) {
        console.error("Upload error:", uploadErr);
        setError(t("editor.syncFailed"));
      }
    } catch (err) {
      console.error("PDF Export Error:", err);

      setError(
        t("editor.exportFailed", {
          error: err.message || String(err)
        })
      );
    } finally {
      setProcessing(false);
    }
  };

  const isEditorReady =
    Boolean(pdfDoc) &&
    totalPages > 0 &&
    !loadFailed;

  return (
    <div className="pdf-editor-container">
      <div className="editor-toolbar">
        <div className="toolbar-group">
          <button
            type="button"
            disabled={processing || !isEditorReady}
            aria-pressed={activeMode === "select"}
            className={`tool-btn ${
              activeMode === "select" ? "active" : ""
            }`}
            onClick={() => setActiveMode("select")}
          >
            {t("editor.select")}
          </button>

          <button
            type="button"
            disabled={processing || !isEditorReady}
            aria-pressed={activeMode === "text"}
            className={`tool-btn ${
              activeMode === "text" ? "active" : ""
            }`}
            onClick={() => setActiveMode("text")}
          >
            {t("editor.text")}
          </button>

          <label className="tool-btn tool-btn-file">
            {t("editor.image")}
            <input
              type="file"
              disabled={processing || !isEditorReady}
              accept="image/png, image/jpeg"
              className="visually-hidden"
              aria-label={t("editor.addImage")}
              onChange={handleImageUpload}
            />
          </label>

          <button
            type="button"
            disabled={processing || !isEditorReady}
            aria-pressed={activeMode === "rect"}
            className={`tool-btn ${
              activeMode === "rect" ? "active" : ""
            }`}
            onClick={() => setActiveMode("rect")}
          >
            {t("editor.rect")}
          </button>

          <button
            type="button"
            disabled={processing || !isEditorReady}
            aria-pressed={activeMode === "ellipse"}
            className={`tool-btn ${
              activeMode === "ellipse" ? "active" : ""
            }`}
            onClick={() => setActiveMode("ellipse")}
          >
            {t("editor.ellipse")}
          </button>

          <button
            type="button"
            disabled={processing || !isEditorReady}
            aria-pressed={activeMode === "line"}
            className={`tool-btn ${
              activeMode === "line" ? "active" : ""
            }`}
            onClick={() => setActiveMode("line")}
          >
            {t("editor.line")}
          </button>

          <button
            type="button"
            disabled={processing || !isEditorReady}
            aria-pressed={activeMode === "draw"}
            className={`tool-btn ${
              activeMode === "draw" ? "active" : ""
            }`}
            onClick={() => setActiveMode("draw")}
          >
            {t("editor.draw")}
          </button>
        </div>

        <div className="toolbar-group">
          <input
            type="color"
            disabled={processing || !isEditorReady}
            value={textColor}
            onChange={(e) => setTextColor(e.target.value)}
            title={t("editor.textColour")}
            aria-label={t("editor.textColour")}
          />

          <input
            type="number"
            disabled={processing || !isEditorReady}
            value={fontSize}
            onChange={(e) =>
              setFontSize(parseInt(e.target.value, 10) || 1)
            }
            style={{ width: "64px" }}
            title={t("editor.fontSize")}
            aria-label={t("editor.fontSize")}
            className="tool-num"
          />

          <input
            type="color"
            disabled={processing || !isEditorReady}
            value={strokeColor}
            onChange={(e) => setStrokeColor(e.target.value)}
            title={t("editor.strokeColour")}
            aria-label={t("editor.strokeColour")}
          />

          <input
            type="number"
            disabled={processing || !isEditorReady}
            value={strokeWidth}
            onChange={(e) =>
              setStrokeWidth(parseInt(e.target.value, 10) || 1)
            }
            style={{ width: "56px" }}
            title={t("editor.strokeWidth")}
            aria-label={t("editor.strokeWidth")}
            className="tool-num"
          />
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            disabled={processing || !isEditorReady}
            className="tool-btn action-btn"
            onClick={deleteSelected}
          >
            {t("editor.delete")}
          </button>

          <button
            type="button"
            className="tool-btn cancel-btn"
            onClick={onCancel}
            disabled={processing}
          >
            {t("common.cancel")}
          </button>

          <button
            type="button"
            className="tool-btn export-btn"
            onClick={exportPdf}
            disabled={processing || !isEditorReady}
          >
            {t("editor.export")}
          </button>
        </div>
      </div>

      {isEditorReady && (
        <div className="editor-pagination">
          <button
            type="button"
            className="page-btn"
            onClick={() => changePage(-1)}
            disabled={currentPage <= 1 || processing}
          >
            {t("common.previous")}
          </button>

          <span>
            {t("pagination.pageOf", {
              page: currentPage,
              total: totalPages
            })}
          </span>

          <button
            type="button"
            className="page-btn"
            onClick={() => changePage(1)}
            disabled={
              currentPage >= totalPages || processing
            }
          >
            {t("common.next")}
          </button>
        </div>
      )}

      {message && (
        <div className="editor-message" role="status">
          {message}
        </div>
      )}

      {error && (
        <div className="editor-error" role="alert">
          {error}
        </div>
      )}

      {downloadUrl && (
        <div className="editor-download">
          <a
            href={downloadUrl}
            download="edited_document.pdf"
            className="download-btn"
          >
            {t("editor.download")}
          </a>
        </div>
      )}

      <div className="canvas-wrapper">
        <div
          className="pdf-page-container"
          style={{
            position: "relative",
            display: "inline-block"
          }}
        >
          <canvas
            ref={pdfCanvasRef}
            style={{ display: "block" }}
          />

          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              zIndex: 2
            }}
          >
            <canvas ref={canvasRef} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default PdfEditor;