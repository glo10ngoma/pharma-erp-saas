import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

const BUSINESS_ERRORS: Record<string, number> = {
  STOCK_INSUFFICIENT: HttpStatus.CONFLICT,
  LOT_EXPIRED: HttpStatus.CONFLICT,
  LOT_BLOCKED: HttpStatus.CONFLICT,
  PURCHASE_NOT_DRAFT: HttpStatus.CONFLICT,
  SALE_NOT_DRAFT: HttpStatus.CONFLICT,
  SALE_NOT_ADVANCE: HttpStatus.CONFLICT,
  SALE_NOT_VALIDATED: HttpStatus.CONFLICT,
  SALE_ALREADY_FULFILLED: HttpStatus.CONFLICT,
  SALE_PICKUP_QUANTITY_INVALID: HttpStatus.BAD_REQUEST,
  SALE_PICKUP_ITEM_NOT_FOUND: HttpStatus.NOT_FOUND,
  SALE_PICKUP_STOCK_INSUFFICIENT: HttpStatus.CONFLICT,
  SALE_PICKUP_NOT_ALLOWED: HttpStatus.FORBIDDEN,
  CASH_SESSION_ALREADY_OPEN: HttpStatus.CONFLICT,
  PAYMENT_INSUFFICIENT: HttpStatus.BAD_REQUEST,
  INVALID_OLD_PASSWORD: HttpStatus.BAD_REQUEST,
  PASSWORD_CONFIRMATION_MISMATCH: HttpStatus.BAD_REQUEST,
  PASSWORD_REUSE_NOT_ALLOWED: HttpStatus.BAD_REQUEST,
  PERMISSION_DENIED: HttpStatus.FORBIDDEN,
  PURCHASE_HAS_NO_ITEMS: HttpStatus.BAD_REQUEST,
  SALE_HAS_NO_ITEMS: HttpStatus.BAD_REQUEST,
  INVALID_PURCHASE_QUANTITY: HttpStatus.BAD_REQUEST,
  INVALID_LOT_NUMBER: HttpStatus.BAD_REQUEST,
  INVALID_EXPIRY_DATE: HttpStatus.BAD_REQUEST,
  SITE_NOT_ALLOWED: HttpStatus.FORBIDDEN,
  SITE_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  SUPPLIER_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  ARTICLE_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  CUSTOMER_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  ROLE_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  CURRENCY_NOT_FOUND: HttpStatus.BAD_REQUEST,
  PAYMENT_METHOD_NOT_FOUND: HttpStatus.BAD_REQUEST,
  INVALID_SETTLEMENT_AMOUNT: HttpStatus.BAD_REQUEST,
  INVALID_SETTLEMENT_RETURN: HttpStatus.BAD_REQUEST,
  CHANGE_NOT_ALLOWED_FOR_NON_CASH: HttpStatus.BAD_REQUEST,
  SETTLEMENT_REASON_REQUIRED: HttpStatus.BAD_REQUEST,
  EXCHANGE_RATE_REQUIRED: HttpStatus.BAD_REQUEST,
  PURCHASE_NOT_FOUND: HttpStatus.NOT_FOUND,
  SALE_NOT_FOUND: HttpStatus.NOT_FOUND,
  CASH_SESSION_NOT_FOUND: HttpStatus.NOT_FOUND,
  CASH_SESSION_NOT_OPEN: HttpStatus.BAD_REQUEST,
  CASH_SESSION_TOO_OLD: HttpStatus.CONFLICT,
  CASH_SESSION_NOT_CLOSED: HttpStatus.BAD_REQUEST,
  CASH_REGISTER_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  CASH_REGISTER_REQUIRED: HttpStatus.BAD_REQUEST,
  CASH_REGISTER_NOT_FOUND: HttpStatus.NOT_FOUND,
  CASH_REGISTER_IN_USE: HttpStatus.CONFLICT,
  CASH_REGISTER_NAME_ALREADY_EXISTS: HttpStatus.CONFLICT,
  CASH_REGISTER_SESSION_ALREADY_OPEN: HttpStatus.CONFLICT,
  CASH_DISCREPANCY_REASON_REQUIRED: HttpStatus.BAD_REQUEST,
  CASH_REVIEW_NOT_PENDING: HttpStatus.BAD_REQUEST,
  CASH_REVIEW_NOTE_REQUIRED: HttpStatus.BAD_REQUEST,
  CASH_REVIEW_SAME_USER: HttpStatus.FORBIDDEN,
  ORGANIZATION_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  INSURANCE_PLAN_NOT_ACTIVE: HttpStatus.BAD_REQUEST,
  MEMBERSHIP_NOT_ACTIVE: HttpStatus.BAD_REQUEST,
  CUSTOMER_REQUIRED_FOR_INSURANCE: HttpStatus.BAD_REQUEST,
  RECEIVABLE_NOT_FOUND: HttpStatus.NOT_FOUND,
  RECEIVABLE_PAYMENT_TOO_HIGH: HttpStatus.BAD_REQUEST,
  INVENTORY_NOT_FOUND: HttpStatus.NOT_FOUND,
  INVENTORY_NOT_DRAFT: HttpStatus.CONFLICT,
  INVENTORY_NOT_IN_PROGRESS: HttpStatus.CONFLICT,
  INVENTORY_NOT_CLOSED: HttpStatus.CONFLICT,
  INVENTORY_ALREADY_VALIDATED: HttpStatus.CONFLICT,
  INVENTORY_VALIDATED_LOCKED: HttpStatus.CONFLICT,
  INVENTORY_EMPTY: HttpStatus.BAD_REQUEST,
  INVENTORY_ITEM_NOT_COUNTED: HttpStatus.BAD_REQUEST,
  STOCK_NOT_FOUND: HttpStatus.NOT_FOUND,
  TRANSFER_NOT_FOUND: HttpStatus.NOT_FOUND,
  TRANSFER_NOT_DRAFT: HttpStatus.CONFLICT,
  TRANSFER_EMPTY: HttpStatus.BAD_REQUEST,
  TRANSFER_SAME_SITE: HttpStatus.BAD_REQUEST,
  INVALID_TRANSFER_QUANTITY: HttpStatus.BAD_REQUEST,
  LOT_NOT_IN_TENANT: HttpStatus.BAD_REQUEST,
  ACCOUNTING_ENTRY_NOT_BALANCED: HttpStatus.BAD_REQUEST,
  ACCOUNTING_JOURNAL_NOT_FOUND: HttpStatus.BAD_REQUEST,
  ACCOUNTING_ACCOUNT_NOT_FOUND: HttpStatus.BAD_REQUEST,
};

@Catch(Error)
export class BusinessErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(BusinessErrorFilter.name);

  catch(exception: Error, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest<Request & { url?: string }>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const message = typeof payload === 'string' ? payload : (payload as { message?: unknown }).message;

      return response.status(status).json({
        statusCode: status,
        error: this.normalizeMessage(message),
        message: this.normalizeMessage(message),
        path: request.url,
      });
    }

    const status = BUSINESS_ERRORS[exception.message] ?? HttpStatus.INTERNAL_SERVER_ERROR;
    const message = status === HttpStatus.INTERNAL_SERVER_ERROR ? 'INTERNAL_SERVER_ERROR' : exception.message;

    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        JSON.stringify({
          name: exception.name,
          message: exception.message,
          stack: exception.stack,
          path: request.url,
        }),
      );
    }

    return response.status(status).json({
      statusCode: status,
      error: message,
      message,
      path: request.url,
    });
  }

  private normalizeMessage(message: unknown) {
    if (Array.isArray(message)) return message.join('; ');
    if (typeof message === 'string') return message;
    return 'REQUEST_FAILED';
  }
}
