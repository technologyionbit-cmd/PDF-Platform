<?php
require_once 'C:/xampp/htdocs/OnlinePDFPlatform/backend/config/database.php';
$stmt = $pdo->query('SELECT slug, name FROM tools');
foreach ($stmt as $row) {
    echo $row['slug'] . ' : ' . $row['name'] . "\n";
}
