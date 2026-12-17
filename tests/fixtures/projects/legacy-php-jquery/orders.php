<?php
$conn = mysql_connect("localhost", "orders", getenv("DB_PASS"));
$id = intval($_GET["id"]);
$result = mysql_query("SELECT * FROM orders WHERE id = " . $id);
echo json_encode(mysql_fetch_assoc($result));
