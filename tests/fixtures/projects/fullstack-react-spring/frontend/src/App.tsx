import { useEffect, useState } from "react";

type Order = { id: number; customer: string; total: number };

export function App() {
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    fetch("/api/orders")
      .then((r) => r.json())
      .then(setOrders);
  }, []);
  return (
    <ul>
      {orders.map((o) => (
        <li key={o.id}>{o.customer}: {o.total}</li>
      ))}
    </ul>
  );
}
