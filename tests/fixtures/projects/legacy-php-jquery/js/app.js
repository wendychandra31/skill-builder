$(document).ready(function () {
  $("#orders tr").click(function () {
    $.ajax({ url: "orders.php", data: { id: $(this).data("id") } });
  });
});
