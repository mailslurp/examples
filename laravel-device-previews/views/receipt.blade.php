<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Order {{ $order }} confirmed</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (prefers-color-scheme: dark) {
      .canvas { background-color: #101728 !important; }
      .card { background-color: #202e46 !important; color: #f4f7ff !important; }
      .link { color: #9deede !important; }
    }
  </style>
</head>
<body class="canvas" style="margin:0;background-color:#eaf1f5">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
    <tr><td align="center" style="padding:28px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px">
        <tr><td style="background-color:#0d615c;color:#fff;padding:20px 28px;font:700 17px Arial,sans-serif">Harbour Paper Co.</td></tr>
        <tr><td class="card" style="background-color:#fff;color:#142033;padding:28px;font:17px/1.6 Arial,sans-serif">
          <h1 style="font-size:26px;margin:0">Order {{ $order }} confirmed</h1>
          <p>Hi {{ $customer }}, your order is in. We’ll send tracking details when it ships.</p>
          <p>Studio notebook &times; 2<br><strong>Total paid {{ $total }}</strong></p>
          <a class="link" href="https://example.com/orders/{{ $order }}" style="color:#0d615c;font-weight:bold">View your order &rarr;</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
