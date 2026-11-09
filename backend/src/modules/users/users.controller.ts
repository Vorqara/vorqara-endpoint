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

import { UsersService } from './users.service';

import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '../permissions/constants/permissions.constants';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
  ) {}

  @Permissions(PERMISSIONS.USERS_CREATE)
  @ApiOperation({
    summary: 'Create a new user',
  })
  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @Permissions(PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary: 'Get all active users',
  })
  @Get()
  findAll() {
    return this.usersService.findAll();
  }

  @Permissions(PERMISSIONS.USERS_READ)
  @ApiOperation({
    summary: 'Get user by ID',
  })
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @Permissions(PERMISSIONS.USERS_UPDATE)
  @ApiOperation({
    summary: 'Update user profile or password',
  })
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(id, dto);
  }

  @Permissions(PERMISSIONS.USERS_DELETE)
  @ApiOperation({
    summary: 'Soft-delete user',
  })
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.usersService.remove(id);
  }
}
