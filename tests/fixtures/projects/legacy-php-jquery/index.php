<?php
$conn = mysql_connect("localhost", "orders", getenv("DB_PASS"));
mysql_select_db("orders", $conn);
$result = mysql_query("SELECT id, customer FROM orders ORDER BY id DESC LIMIT 50");
?>
<html>
<head><script src="js/jquery-1.12.4.min.js"></script><script src="js/app.js"></script></head>
<body>
<table id="orders">
<?php while ($row = mysql_fetch_assoc($result)) { echo "<tr><td>" . $row["customer"] . "</td></tr>"; } ?>
</table>
</body>
</html>
