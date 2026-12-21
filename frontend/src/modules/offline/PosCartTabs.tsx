import { type OfflineCart } from './offline-types';
import { formatMoney } from '../../utils/money';

type PosCartTabsProps = {
  carts: OfflineCart[];
  activeCartId: string;
  counterCustomerId: string | null;
  disabled: boolean;
  onSelect: (cartId: string) => void;
  onNew: () => void;
  onClose: (cart: OfflineCart) => void;
};

/** Nom affiché sur un onglet : le client s'il est choisi, sinon "Panier n". */
export function cartTabLabel(cart: OfflineCart, position: number, counterCustomerId: string | null) {
  const hasNamedCustomer = Boolean(cart.customerId) && cart.customerId !== counterCustomerId;
  return hasNamedCustomer && cart.customerNameSnapshot ? cart.customerNameSnapshot : `Panier ${position + 1}`;
}

/**
 * Plusieurs paniers ouverts en même temps (un par client en attente).
 * Alt+N crée un panier, Alt+1 à Alt+9 change de panier.
 */
export function PosCartTabs({ carts, activeCartId, counterCustomerId, disabled, onSelect, onNew, onClose }: PosCartTabsProps) {
  return (
    <div aria-label="Paniers en cours" className="pos-cart-tabs" role="tablist">
      {carts.map((cart, position) => {
        const active = cart.cartId === activeCartId;
        const label = cartTabLabel(cart, position, counterCustomerId);
        const canClose = carts.length > 1 || cart.itemCount > 0;
        return (
          <div className={`pos-cart-tab${active ? ' is-active' : ''}`} key={cart.cartId}>
            <button
              aria-selected={active}
              className="pos-cart-tab-main"
              disabled={disabled}
              onClick={() => onSelect(cart.cartId)}
              role="tab"
              title={position < 9 ? `${label} (Alt+${position + 1})` : label}
              type="button"
            >
              <span className="pos-cart-tab-label">{label}</span>
              <span className="pos-cart-tab-meta">
                {cart.itemCount === 0
                  ? 'vide'
                  : `${cart.itemCount} art. · ${formatMoney(cart.total, cart.currency)}`}
              </span>
            </button>
            {canClose && (
              <button
                aria-label={`Fermer ${label}`}
                className="pos-cart-tab-close"
                disabled={disabled}
                onClick={() => onClose(cart)}
                title={`Fermer ${label}`}
                type="button"
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      <button className="pos-cart-tab-new" disabled={disabled} onClick={onNew} title="Nouveau panier (Alt+N)" type="button">
        <span aria-hidden="true">+</span> Nouveau panier
      </button>
    </div>
  );
}
