import React, { useEffect, useState } from "react";
import { formatPrice } from "@marketplace/shared";

export default function App() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    fetch("/api/items").then((r) => r.json()).then(setItems);
  }, []);
  return items.map((i) => <p key={i.id}>{i.name} {formatPrice(i.price)}</p>);
}
