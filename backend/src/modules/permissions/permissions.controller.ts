import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PERMISSIONS } from './constants/permissions.constants';

import { PermissionsService } from './permissions.service';

import { CreatePermissionDto } from './dto/create-permission.dto';
import { UpdatePermissionDto } from './dto/update-permission.dto';

@ApiTags('Permissions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('permissions')
export class PermissionsController {
  constructor(
    private readonly permissionsService: PermissionsService,
  ) {}

  @Post()
  @Permissions(PERMISSIONS.PERMISSIONS_CREATE)
  @ApiOperation({
    summary: 'Create a permission',
  })
  create(
    @Body()
    dto: CreatePermissionDto,
    @CurrentUser() user: any,
  ) {
    return this.permissionsService.create(dto, user.id);
  }

  @Get()
  @Permissions(PERMISSIONS.PERMISSIONS_READ)
  @ApiOperation({
    summary: 'Get all permissions',
  })
  findAll() {
    return this.permissionsService.findAll();
  }

  @Get(':id')
  @Permissions(PERMISSIONS.PERMISSIONS_READ)
  @ApiOperation({
    summary: 'Get permission by ID',
  })
  findOne(
    @Param('id')
    id: string,
  ) {
    return this.permissionsService.findOne(id);
  }

  @Patch(':id')
  @Permissions(PERMISSIONS.PERMISSIONS_UPDATE)
  @ApiOperation({
    summary: 'Update permission',
  })
  update(
    @Param('id')
    id: string,

    @Body()
    dto: UpdatePermissionDto,
    @CurrentUser() user: any,
  ) {
    return this.permissionsService.update(
      id,
      dto,
      user.id,
    );
  }

  @Delete(':id')
  @Permissions(PERMISSIONS.PERMISSIONS_DELETE)
  @ApiOperation({
    summary: 'Delete permission',
  })
  remove(
    @Param('id')
    id: string,
    @CurrentUser() user: any,
  ) {
    return this.permissionsService.remove(id, user.id);
  }
}
