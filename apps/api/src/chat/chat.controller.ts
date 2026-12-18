import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest, SessionGuard } from '../auth/session.guard';
import { ChatMessageDto, OpenChatThreadDto } from './chat.dto';
import { ChatService } from './chat.service';

@ApiTags('chat')
@Controller('chat')
@UseGuards(SessionGuard)
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('assistant/status')
  @ApiOperation({ summary: 'Kiểm tra chatbot n8n đã được cấu hình hay chưa' })
  assistantStatus() {
    return this.chat.assistantStatus();
  }

  @Get('ai/conversations')
  @ApiOperation({ summary: 'Danh sách cuộc trò chuyện AI riêng của tài khoản hiện tại' })
  listAiConversations(@Req() request: AuthenticatedRequest) {
    return this.chat.listAiConversations(request.user.sub);
  }

  @Post('ai/conversations')
  @ApiOperation({ summary: 'Tạo cuộc trò chuyện AI riêng' })
  createAiConversation(@Req() request: AuthenticatedRequest) {
    return this.chat.createAiConversation(request.user.sub);
  }

  @Delete('ai/conversations/:conversationId')
  @ApiOperation({ summary: 'Xóa vĩnh viễn cuộc trò chuyện AI và toàn bộ lịch sử của tài khoản hiện tại' })
  deleteAiConversation(
    @Req() request: AuthenticatedRequest,
    @Param('conversationId') conversationId: string
  ) {
    return this.chat.deleteAiConversation(request.user.sub, conversationId);
  }

  @Get('ai/conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Lịch sử chat AI riêng của tài khoản hiện tại' })
  aiMessages(
    @Req() request: AuthenticatedRequest,
    @Param('conversationId') conversationId: string
  ) {
    return this.chat.aiMessages(request.user.sub, conversationId);
  }

  @Post('ai/conversations/:conversationId/messages')
  @ApiOperation({ summary: 'Gửi câu hỏi cho AI trong cuộc trò chuyện riêng' })
  sendAiMessage(
    @Req() request: AuthenticatedRequest,
    @Param('conversationId') conversationId: string,
    @Body() input: ChatMessageDto
  ) {
    return this.chat.sendAiMessage(request.user.sub, conversationId, input);
  }

  @Get('threads')
  @ApiOperation({ summary: 'Danh sách cuộc trò chuyện của người mua hiện tại' })
  listBuyerThreads(@Req() request: AuthenticatedRequest) {
    return this.chat.listBuyerThreads(request.user.sub);
  }

  @Post('threads')
  @ApiOperation({ summary: 'Mở hoặc tạo cuộc trò chuyện với cửa hàng' })
  openThread(@Req() request: AuthenticatedRequest, @Body() input: OpenChatThreadDto) {
    return this.chat.openThread(request.user.sub, input);
  }

  @Get('threads/:threadId/messages')
  @ApiOperation({ summary: 'Lịch sử tin nhắn trong cuộc trò chuyện được phép truy cập' })
  messages(@Req() request: AuthenticatedRequest, @Param('threadId') threadId: string) {
    return this.chat.messages(request.user.sub, threadId);
  }

  @Delete('threads/:threadId/messages/:messageId')
  @ApiOperation({ summary: 'Xóa vĩnh viễn một tin nhắn trong cuộc trò chuyện với cửa hàng' })
  deleteMessage(
    @Req() request: AuthenticatedRequest,
    @Param('threadId') threadId: string,
    @Param('messageId') messageId: string
  ) {
    return this.chat.deleteMessage(request.user.sub, threadId, messageId);
  }

  @Post('threads/:threadId/messages')
  @ApiOperation({ summary: 'Gửi tin nhắn giữa người mua và cửa hàng' })
  sendMessage(
    @Req() request: AuthenticatedRequest,
    @Param('threadId') threadId: string,
    @Body() input: ChatMessageDto
  ) {
    return this.chat.sendMessage(request.user.sub, threadId, input);
  }

  @Post('threads/:threadId/assistant')
  @ApiOperation({ summary: 'Gửi câu hỏi cho chatbot n8n; không gửi thông tin tài khoản hoặc địa chỉ' })
  askAssistant(
    @Req() request: AuthenticatedRequest,
    @Param('threadId') threadId: string,
    @Body() input: ChatMessageDto
  ) {
    return this.chat.askAssistant(request.user.sub, threadId, input);
  }
}

@ApiTags('shops')
@Controller('shops/:shopId/chat/threads')
@UseGuards(SessionGuard)
export class ShopChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  @ApiOperation({ summary: 'Hộp thư của cửa hàng (chủ shop và tư vấn)' })
  list(
    @Req() request: AuthenticatedRequest,
    @Param('shopId') shopId: string
  ) {
    return this.chat.listShopThreads(request.user.sub, shopId);
  }
}
