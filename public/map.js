/* global L */
const map = L.map('map', { zoomControl: false }).fitBounds([
  [43.33, -80.1],
  [44.13, -78.69],
]); // the whole delivery area
L.control.zoom({ position: 'bottomright' }).addTo(map);
// Vector basemap drawn by MapLibre inside the Leaflet map. No API key needed.
L.maplibreGL({
  style: 'https://tiles.openfreemap.org/styles/positron',
  attribution:
    '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);
map.on('zoomstart', () => map.getContainer().classList.add('no-glide'));
map.on('zoomend', () => setTimeout(() => map.getContainer().classList.remove('no-glide'), 100));

const drivers = new Map(); // driverId -> { marker, position }
const orders = new Map(); // orderId -> order shown on the map and in the panel
const statusText = document.getElementById('status');
const orderList = document.getElementById('orders');
const messageList = document.getElementById('messages');

// Top-down car, pointing north.
const CAR_SVG = `<svg width="30" height="30" viewBox="0 0 30 30">
  <rect x="8" y="2" width="14" height="26" rx="5" fill="#111"/>
  <rect x="10" y="8" width="10" height="5" rx="2" fill="#fff"/>
  <rect x="10" y="20" width="10" height="3" rx="1.5" fill="#fff"/>
</svg>`;

const carIcon = L.divIcon({ className: 'car', html: CAR_SVG, iconSize: [30, 30] });
// Shopfront for the restaurant, person for the customer.
const PIN_PATHS = {
  shop: 'M4 4h16l1.5 5a2.5 2.5 0 0 1-4.5 1.2 2.9 2.9 0 0 1-5 0 2.9 2.9 0 0 1-5 0A2.5 2.5 0 0 1 2.500 9zM5 13h14v7h-5v-4h-4v4H5z',
  user: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c0-4.400 3.600-7 8-7s8 2.600 8 7z',
};
const pinIcon = (kind) =>
  L.divIcon({
    className: `pin ${kind}`,
    html: `<span><svg viewBox="0 0 24 24" width="18" height="18"><path d="${PIN_PATHS[kind]}"/></svg></span>`,
    iconSize: [30, 30],
  });

function moveDriver(driverId, position) {
  const driver = drivers.get(driverId);
  if (!driver) {
    const marker = L.marker(position, { icon: carIcon, zIndexOffset: 1000 })
      .bindTooltip(driverId)
      .addTo(map);
    drivers.set(driverId, { marker, position });
    return;
  }
  const from = map.project(driver.position);
  const to = map.project(position);
  driver.position = position;
  driver.marker.setLatLng(position);
  if (from.distanceTo(to) > 0) {
    const degrees = (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI;
    driver.marker.getElement().firstElementChild.style.transform = `rotate(${degrees}deg)`;
  }
}

/** Line from the driver to the next stop, plus the leg still to come. */
function drawRoute(order) {
  const driver = drivers.get(order.driverId);
  if (!driver) return;
  const target = order.pickedUp ? order.customer : order.restaurant;
  order.current.setLatLngs([driver.position, target]);
  order.upcoming.setLatLngs(order.pickedUp ? [] : [order.restaurant, order.customer]);
}

function etaText(seconds) {
  if (seconds === undefined) return '…';
  return seconds < 60 ? '<1 min' : `${Math.ceil(seconds / 60)} min`;
}

function render(order) {
  order.item.classList.toggle('picked-up', order.pickedUp);
  order.stateText.textContent = order.nearby
    ? 'Almost there'
    : order.pickedUp
      ? 'On the way to customer'
      : 'Heading to restaurant';
  order.etaText.textContent = etaText(order.eta);
}

function createCard(orderId, driverId) {
  const item = document.createElement('li');
  const div = (className, parent, text = '') => {
    const element = document.createElement('div');
    element.className = className;
    element.textContent = text;
    parent.append(element);
    return element;
  };
  const top = div('card-top', item);
  const stateText = div('card-state', top);
  const eta = div('card-eta', top);
  div('card-sub', item, `${driverId} · ${orderId}`);
  div('card-progress', item);
  item.addEventListener('click', () => {
    const driver = drivers.get(driverId);
    if (driver) map.panTo(driver.position);
  });
  orderList.append(item);
  return { item, stateText, etaText: eta };
}

function removeOrder(orderId) {
  const order = orders.get(orderId);
  if (!order) return;
  order.layers.forEach((layer) => layer.remove());
  order.item.remove();
  orders.delete(orderId);
}

function addMessage(text) {
  const item = document.createElement('li');
  item.textContent = text;
  messageList.prepend(item);
  while (messageList.children.length > 20) messageList.lastChild.remove();
}

const handlers = {
  DriverLocation({ driverId, lat, lng }) {
    moveDriver(driverId, [lat, lng]);
    for (const order of orders.values()) if (order.driverId === driverId) drawRoute(order);
  },
  OrderAssigned({ orderId, driverId, restaurant, customer }) {
    removeOrder(orderId);
    const pickup = L.marker(restaurant, { icon: pinIcon('shop') }).bindTooltip('Restaurant');
    const dropoff = L.marker(customer, { icon: pinIcon('user') }).bindTooltip('Customer');
    const current = L.polyline([], { color: '#111', weight: 4, opacity: 0.85 });
    const upcoming = L.polyline([], { color: '#111', weight: 3, opacity: 0.35, dashArray: '2 8' });
    const layers = [pickup, dropoff, current, upcoming];
    layers.forEach((layer) => layer.addTo(map));
    const order = {
      driverId,
      restaurant,
      customer,
      current,
      upcoming,
      layers,
      pickedUp: false,
      nearby: false,
      ...createCard(orderId, driverId),
    };
    orders.set(orderId, order);
    drawRoute(order);
    render(order);
  },
  OrderPickedUp({ orderId }) {
    const order = orders.get(orderId);
    if (!order) return;
    order.pickedUp = true;
    drawRoute(order);
    render(order);
  },
  OrderDelivered({ orderId }) {
    removeOrder(orderId);
    addMessage(`${orderId} delivered`);
  },
  EtaUpdated({ orderId, etaSeconds }) {
    const order = orders.get(orderId);
    if (!order) return;
    order.eta = etaSeconds;
    render(order);
  },
  DriverNearby({ orderId, driverId, distanceMeters }) {
    const order = orders.get(orderId);
    if (order) {
      order.nearby = true;
      render(order);
    }
    addMessage(`${driverId} is nearby for ${orderId} (${distanceMeters} m)`);
  },
};

function connect() {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${scheme}://${location.host}/ws`);
  socket.addEventListener('open', () => {
    // The server resends active orders, so start from a clean slate.
    [...orders.keys()].forEach(removeOrder);
    messageList.replaceChildren();
    statusText.textContent = 'Live';
  });
  socket.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    handlers[event.type]?.(event);
  });
  socket.addEventListener('close', () => {
    statusText.textContent = 'Disconnected, retrying…';
    setTimeout(connect, 2000);
  });
}

connect();
