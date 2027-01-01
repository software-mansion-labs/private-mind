import BookOpenIcon from '../../assets/icons/book-open.svg';
import ChatIcon from '../../assets/icons/chat.svg';
import CopyIcon from '../../assets/icons/copy.svg';
import EditIcon from '../../assets/icons/edit.svg';
import FlashIcon from '../../assets/icons/flash.svg';
import InfoCircleIcon from '../../assets/icons/info-circle.svg';
import LinkIcon from '../../assets/icons/link-alt.svg';
import PhoneIcon from '../../assets/icons/phone.svg';
import PlusIcon from '../../assets/icons/plus.svg';
import PlayIcon from '../../assets/icons/player_play.svg';
import ProcessorIcon from '../../assets/icons/processor.svg';
import SearchIcon from '../../assets/icons/search.svg';
import SendIcon from '../../assets/icons/send_icon.svg';
import TrashIcon from '../../assets/icons/trash.svg';
import WebIcon from '../../assets/icons/web.svg';
import WrenchIcon from '../../assets/icons/wrench.svg';
import type { SvgComponent } from '../../utils/SvgComponent';

const TOOL_ICONS: Record<string, SvgComponent> = {
  send_message: SendIcon,
  send_email: SendIcon,
  read_messages: ChatIcon,
  call_phone: PhoneIcon,
  add_contact: PlusIcon,
  remove_alarm: TrashIcon,
  find_contact: SearchIcon,
  play_music: PlayIcon,
  edit_calendar_event: EditIcon,
  set_flashlight: FlashIcon,
  copy_to_clipboard: CopyIcon,
  open_link: LinkIcon,
  open_map: WebIcon,
  web_search: WebIcon,
  search_documents: BookOpenIcon,
  search_conversations: ChatIcon,
  get_device_status: InfoCircleIcon,
  calculate: ProcessorIcon,
  convert_units: ProcessorIcon,
};

export const toolIconFor = (name?: string): SvgComponent =>
  (name && TOOL_ICONS[name]) || WrenchIcon;
