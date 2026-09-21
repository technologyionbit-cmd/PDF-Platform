<?php
$files = ['pdf_to_grayscale.php', 'pdf_to_word.php', 'word_to_pdf.php', 'excel_to_pdf.php', 'pdf_to_excel.php', 'search_pdf.php', 'edit_pdf_text.php', 'edit_pdf.php', 'png_to_pdf.php'];
foreach ($files as $file) {
    if (file_exists($file)) {
        $content = file_get_contents($file);
        echo str_pad($file, 25) . ': ' . (strpos($content, 'requireUser') !== false ? 'auth ' : '---- ') . (strpos($content, 'registerProcessedFile') !== false ? 'registered' : '----------') . "\n";
    } else {
        echo $file . ": NOT FOUND\n";
    }
}
