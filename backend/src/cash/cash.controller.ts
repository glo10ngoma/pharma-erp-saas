import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { AuthUser } from '../common/types/auth-user';
import { CloseCashSessionDto } from './dto/close-cash-session.dto';
import { CreateCashExpenseDto } from './dto/create-cash-expense.dto';
import { OpenCashSessionDto } from './dto/open-cash-session.dto';
import { CreateCashRegisterDto, UpdateCashRegisterDto } from './dto/cash-register.dto';
import { ReviewCashSessionDto } from './dto/review-cash-session.dto';
import { CashService } from './cash.service';

@ApiTags('cash')
@ApiBearerAuth()
@Controller('cash')
export class CashController {
  constructor(private readonly service: CashService) {}

  @Get('sessions')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: 'Liste des sessions caisse' })
  findSessions(@CurrentUser() user: AuthUser) {
    return this.service.findSessions(user);
  }

  @Post('sessions/open')
  @RequirePermission('cash_sessions.open')
  @ApiOperation({ summary: 'Ouvrir une session caisse' })
  openSession(@CurrentUser() user: AuthUser, @Body() dto: OpenCashSessionDto, @Req() request: { ip?: string }) {
    return this.service.openSession(user, dto, request.ip);
  }

  @Get('sessions/current')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: 'Session caisse ouverte courante' })
  currentSession(
    @CurrentUser() user: AuthUser,
    @Query('siteId') siteId?: string,
    @Query('deviceUuid') deviceUuid?: string,
    @Query('workstationId') workstationId?: string,
  ) {
    return this.service.currentSession(user, siteId, deviceUuid, workstationId);
  }

  @Get('sessions/open-for-user')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: 'Session caisse ouverte pour le vendeur' })
  openSessionForUser(@CurrentUser() user: AuthUser, @Query('siteId') siteId?: string) {
    return this.service.openSessionForUser(user, siteId);
  }

  @Post('sessions/:id/close')
  @RequirePermission('cash_sessions.close')
  @ApiOperation({ summary: 'Fermer une session caisse' })
  closeSession(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CloseCashSessionDto, @Req() request: { ip?: string }) {
    return this.service.closeSession(user, id, dto, request.ip);
  }

  @Post('sessions/:id/review')
  @RequirePermission('cash_sessions.validate')
  @ApiOperation({ summary: "Valider ou rejeter l'écart de clôture d'une session caisse" })
  reviewSession(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReviewCashSessionDto, @Req() request: { ip?: string }) {
    return this.service.reviewSession(user, id, dto, request.ip);
  }

  @Get('policy')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: 'Règles de caisse : tolérance des écarts, durée maximale de session' })
  policy(@CurrentUser() user: AuthUser) {
    return this.service.policy(user);
  }

  @Get('sessions/suggested-fund')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: "Fonds de caisse proposé à l'ouverture (dernier comptage de clôture)" })
  suggestedFund(@CurrentUser() user: AuthUser, @Query('siteId') siteId: string, @Query('cashRegisterId') cashRegisterId?: string) {
    return this.service.suggestedFund(user, siteId, cashRegisterId);
  }

  @Get('registers')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: 'Caisses du site' })
  findRegisters(@CurrentUser() user: AuthUser, @Query('siteId') siteId?: string) {
    return this.service.findRegisters(user, siteId);
  }

  @Post('registers')
  @RequirePermission('cash_registers.create')
  @ApiOperation({ summary: 'Ajouter une caisse à un site' })
  createRegister(@CurrentUser() user: AuthUser, @Body() dto: CreateCashRegisterDto) {
    return this.service.createRegister(user, dto);
  }

  @Patch('registers/:id')
  @RequirePermission('cash_registers.create')
  @ApiOperation({ summary: 'Renommer, activer ou désactiver une caisse' })
  updateRegister(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateCashRegisterDto) {
    return this.service.updateRegister(user, id, dto);
  }

  @Get('movements')
  @RequirePermission('cash_registers.read')
  @ApiOperation({ summary: 'Liste des mouvements caisse' })
  findMovements(@CurrentUser() user: AuthUser, @Query('sessionId') sessionId?: string) {
    return this.service.findMovements(user, sessionId);
  }

  @Post('expenses')
  @RequirePermission('cash_expenses.create')
  @ApiOperation({ summary: 'Creer une depense caisse' })
  createExpense(@CurrentUser() user: AuthUser, @Body() dto: CreateCashExpenseDto) {
    return this.service.createExpense(user, dto);
  }
}
